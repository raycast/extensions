import { raceWithAbort } from "./async";
import { computeVolPart, isAllowedWbHost } from "./urls";

export const UPSTREAMS_URL = "https://cdn.wbbasket.ru/api/v3/upstreams";
export const UPSTREAMS_TTL_MS = 12 * 60 * 60 * 1000;
export const BASKET_EXTRAPOLATION_STEP = 768;
const MAX_VOL_CACHE_ENTRIES = 10_000;

export interface BasketRouteRange {
  host: string;
  from: number;
  to: number;
}

export interface RawUpstreamHostEntry {
  host?: unknown;
  vol_range_from?: unknown;
  vol_range_to?: unknown;
  from?: unknown;
  to?: unknown;
}

export interface BasketRouterStats {
  rangeCount: number;
  maxKnownVol: number;
  cachedVols: number;
  source: "fallback" | "seed" | "upstreams";
  upstreamsLoadedAt: number;
  upstreamsFresh: boolean;
}

/**
 * Official `origin.mediabasket_route_map[0].hosts` upper `vol` bounds
 * (index `i` -> `basket-(i+1).wbbasket.ru`, verified through `basket-71`, `vol <= 33413`).
 * Above `basket-40` (`vol = 9605`), each subsequent basket covers `+768` vols.
 */
export const FALLBACK_BASKET_UPPER_VOLS: readonly number[] = [
  143, 287, 431, 719, 1007, 1061, 1115, 1169, 1313, 1601, 1655, 1919, 2045, 2189, 2405, 2621, 2837, 3053, 3269, 3485,
  3701, 3917, 4133, 4349, 4565, 4877, 5189, 5501, 5813, 6125, 6437, 6749, 7061, 7373, 7685, 7997, 8309, 8741, 9173,
  9605, 10373, 11141, 11909, 12677, 13445, 14213, 14981, 15749, 16517, 17285, 18053, 18821, 19589, 20357, 21125, 21893,
  22661, 23429, 24197, 24965, 25733, 26501, 27269, 28037, 28805, 29573, 30341, 31109, 31877, 32645, 33413,
];

export function formatBasketHost(basketNumber: number): string {
  const n = Math.max(1, Math.trunc(basketNumber));
  return `basket-${String(n).padStart(2, "0")}.wbbasket.ru`;
}

function parseBasketNumberFromHost(host: string): number | null {
  const m = host.toLowerCase().match(/^basket-(\d+)\.wbbasket\.ru$/);
  if (!m) return null;
  const n = Number.parseInt(m[1], 10);
  return Number.isFinite(n) && n >= 1 ? n : null;
}

function isMediaBasketHost(host: string): boolean {
  const clean = host.trim().toLowerCase();
  if (!clean || !isAllowedWbHost(clean)) return false;
  return clean.endsWith(".wbbasket.ru") || clean.endsWith(".geobasket.ru");
}

function normalizeHostCandidate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();
  return isMediaBasketHost(clean) ? clean : null;
}

function buildFallbackRanges(): BasketRouteRange[] {
  const out: BasketRouteRange[] = [];
  let from = 0;
  for (let i = 0; i < FALLBACK_BASKET_UPPER_VOLS.length; i++) {
    const to = FALLBACK_BASKET_UPPER_VOLS[i];
    out.push({
      host: formatBasketHost(i + 1),
      from,
      to,
    });
    from = to + 1;
  }
  return out;
}

function parseRangeEntries(rawList: unknown): BasketRouteRange[] {
  if (!Array.isArray(rawList)) return [];
  const parsed: BasketRouteRange[] = [];
  for (const item of rawList as RawUpstreamHostEntry[]) {
    if (!item || typeof item !== "object") continue;
    const host = normalizeHostCandidate(item.host);
    if (!host) continue;
    const rawFrom = item.vol_range_from ?? item.from;
    const rawTo = item.vol_range_to ?? item.to;
    const from = typeof rawFrom === "number" ? rawFrom : typeof rawFrom === "string" ? Number(rawFrom) : Number.NaN;
    const to = typeof rawTo === "number" ? rawTo : typeof rawTo === "string" ? Number(rawTo) : Number.NaN;
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to < from) continue;
    parsed.push({
      host,
      from: Math.trunc(from),
      to: Math.trunc(to),
    });
  }
  parsed.sort((a, b) => a.from - b.from || a.to - b.to);
  return parsed;
}

function extractRangesFromUpstreamsPayload(payload: unknown): BasketRouteRange[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, unknown>;

  const tryRouteMap = (routeMap: unknown): BasketRouteRange[] => {
    if (!Array.isArray(routeMap)) return [];
    const ordered = [
      ...routeMap.filter((e) => e && typeof e === "object" && (e as Record<string, unknown>).method === "range"),
      ...routeMap.filter((e) => e && typeof e === "object" && (e as Record<string, unknown>).method !== "range"),
    ];
    for (const entry of ordered) {
      const hosts = (entry as Record<string, unknown>).hosts;
      const ranges = parseRangeEntries(hosts);
      if (ranges.length > 0) return ranges;
    }
    return [];
  };

  const origin = root.origin as Record<string, unknown> | undefined;
  const fromOrigin = tryRouteMap(origin?.mediabasket_route_map);
  if (fromOrigin.length > 0) return fromOrigin;

  const recommend = root.recommend as Record<string, unknown> | undefined;
  const fromRecommend = tryRouteMap(recommend?.mediabasket_route_map);
  if (fromRecommend.length > 0) return fromRecommend;

  if (Array.isArray(root.mediabasket_route_map)) {
    const directMap = tryRouteMap(root.mediabasket_route_map);
    if (directMap.length > 0) return directMap;
  }
  if (Array.isArray(root.hosts)) {
    return parseRangeEntries(root.hosts);
  }

  return [];
}

export class BasketRouter {
  private ranges: BasketRouteRange[];
  private readonly volCache = new Map<number, string>();
  private upstreamsLoadedAt = 0;
  private source: "fallback" | "seed" | "upstreams" = "fallback";
  private inflightLoad: Promise<boolean> | null = null;
  private readonly ttlMs: number;

  constructor(opts?: {
    ttlMs?: number;
    initialRanges?: ReadonlyArray<RawUpstreamHostEntry>;
    routeMapping?: Record<string, string>;
  }) {
    this.ttlMs = opts?.ttlMs && opts.ttlMs > 0 ? opts.ttlMs : UPSTREAMS_TTL_MS;
    this.ranges = buildFallbackRanges();
    if (opts?.initialRanges?.length) {
      this.seedFromRouteMapping(opts.initialRanges);
    }
    if (opts?.routeMapping) {
      this.seedFromRouteMapping(opts.routeMapping);
    }
  }

  seedFromRouteMapping(
    mapping?: Record<string, string> | ReadonlyArray<RawUpstreamHostEntry> | Record<string, unknown>,
  ): number {
    if (!mapping) return 0;

    if (Array.isArray(mapping)) {
      const parsed = parseRangeEntries(mapping);
      if (parsed.length > 0) {
        this.ranges = parsed;
        if (this.source === "fallback") this.source = "seed";
        return parsed.length;
      }
      return 0;
    }

    if (typeof mapping !== "object") return 0;

    const fromPayload = extractRangesFromUpstreamsPayload(mapping);
    if (fromPayload.length > 0) {
      this.ranges = fromPayload;
      if (this.source === "fallback") this.source = "seed";
      return fromPayload.length;
    }

    const explicitRanges: BasketRouteRange[] = [];
    let applied = 0;

    for (const [k, rawVal] of Object.entries(mapping)) {
      const host = normalizeHostCandidate(rawVal);
      if (!host) continue;

      const rangeMatch = k.trim().match(/^(\d+)\s*(?:-|\.\.)\s*(\d+)$/);
      if (rangeMatch) {
        const from = Number.parseInt(rangeMatch[1], 10);
        const to = Number.parseInt(rangeMatch[2], 10);
        if (Number.isFinite(from) && Number.isFinite(to) && to >= from) {
          explicitRanges.push({ host, from, to });
          applied++;
        }
        continue;
      }

      if (/^\d{1,3}$/.test(k.trim())) {
        const idx = Number.parseInt(k.trim(), 10) - 1;
        if (idx >= 0 && idx < this.ranges.length) {
          this.ranges[idx] = { ...this.ranges[idx], host };
          applied++;
        }
      }
    }

    if (explicitRanges.length > 0) {
      explicitRanges.sort((a, b) => a.from - b.from || a.to - b.to);
      this.ranges = explicitRanges;
    }
    if (applied > 0 && this.source === "fallback") {
      this.source = "seed";
    }
    return applied;
  }

  /**
   * Lazily fetches `https://cdn.wbbasket.ru/api/v3/upstreams` with 12h TTL and StrictMode-safe
   * in-flight deduplication (`raceWithAbort` wraps caller signal without aborting the shared load).
   */
  async loadUpstreams(
    fetcher: (url: string) => Promise<unknown>,
    opts?: { force?: boolean; ttlMs?: number; url?: string; signal?: AbortSignal },
  ): Promise<boolean> {
    const ttl = opts?.ttlMs && opts.ttlMs > 0 ? opts.ttlMs : this.ttlMs;
    if (!opts?.force && this.upstreamsLoadedAt > 0 && Date.now() - this.upstreamsLoadedAt < ttl) {
      return true;
    }

    if (!this.inflightLoad) {
      const url = opts?.url || UPSTREAMS_URL;
      const taskPromise = (async (): Promise<boolean> => {
        try {
          const payload = await fetcher(url);
          const parsed = extractRangesFromUpstreamsPayload(payload);
          if (parsed.length >= 10) {
            this.ranges = parsed;
            this.upstreamsLoadedAt = Date.now();
            this.source = "upstreams";
            if (opts?.force) {
              this.volCache.clear();
            }
            return true;
          }
          return false;
        } catch {
          return false;
        }
      })();
      this.inflightLoad = taskPromise;
      taskPromise
        .finally(() => {
          if (this.inflightLoad === taskPromise) {
            this.inflightLoad = null;
          }
        })
        .catch(() => {});
    }

    return raceWithAbort(this.inflightLoad, opts?.signal);
  }

  resolveHostByVol(vol: number): string {
    const v = Math.max(0, Math.trunc(vol));
    const cached = this.volCache.get(v);
    if (cached) return cached;

    let lo = 0;
    let hi = this.ranges.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const r = this.ranges[mid];
      if (v < r.from) {
        hi = mid - 1;
      } else if (v > r.to) {
        lo = mid + 1;
      } else {
        return r.host;
      }
    }

    if (this.ranges.length > 0) {
      const last = this.ranges[this.ranges.length - 1];
      if (v > last.to) {
        const lastNum = parseBasketNumberFromHost(last.host) ?? this.ranges.length;
        const extraSteps = Math.floor((v - last.to - 1) / BASKET_EXTRAPOLATION_STEP) + 1;
        return formatBasketHost(lastNum + extraSteps);
      }
      const nearestIdx = Math.min(Math.max(lo, 0), this.ranges.length - 1);
      return this.ranges[nearestIdx].host;
    }

    return formatBasketHost(1);
  }

  resolveHost(nmId: number): string {
    const { vol } = computeVolPart(nmId);
    return this.resolveHostByVol(vol);
  }

  getProbeCandidates(nmId: number, maxRadius = 2): string[] {
    const { vol } = computeVolPart(nmId);
    const primary = this.resolveHostByVol(vol);
    const radius = Math.max(0, Math.min(6, Math.trunc(maxRadius)));

    const seen = new Set<string>([primary]);
    const result: string[] = [primary];

    const addHost = (host: string | undefined) => {
      if (!host || seen.has(host)) return;
      seen.add(host);
      result.push(host);
    };

    const rangeIdx = this.ranges.findIndex((r) => r.host === primary);
    const primaryNum = parseBasketNumberFromHost(primary) ?? (rangeIdx >= 0 ? rangeIdx + 1 : null);

    const resolveOffsetHost = (delta: number): string | undefined => {
      if (rangeIdx >= 0) {
        const targetIdx = rangeIdx + delta;
        if (targetIdx >= 0 && targetIdx < this.ranges.length) {
          return this.ranges[targetIdx].host;
        }
        if (targetIdx >= this.ranges.length && primaryNum !== null) {
          return formatBasketHost(primaryNum + delta);
        }
        return undefined;
      }
      if (primaryNum !== null) {
        const targetNum = primaryNum + delta;
        if (targetNum < 1) return undefined;
        if (targetNum <= this.ranges.length) {
          return this.ranges[targetNum - 1].host;
        }
        return formatBasketHost(targetNum);
      }
      return undefined;
    };

    for (let d = 1; d <= radius; d++) {
      addHost(resolveOffsetHost(+d));
      addHost(resolveOffsetHost(-d));
    }

    return result;
  }

  rememberHost(nmId: number, host: string): void {
    const { vol } = computeVolPart(nmId);
    this.rememberVolHost(vol, host);
  }

  rememberVolHost(vol: number, host: string): void {
    const clean = normalizeHostCandidate(host);
    if (!clean) return;
    const v = Math.max(0, Math.trunc(vol));
    if (this.volCache.has(v)) {
      this.volCache.delete(v);
    } else if (this.volCache.size >= MAX_VOL_CACHE_ENTRIES) {
      const oldestKey = this.volCache.keys().next().value;
      if (oldestKey !== undefined) this.volCache.delete(oldestKey);
    }
    this.volCache.set(v, clean);
  }

  getRanges(): readonly BasketRouteRange[] {
    return this.ranges;
  }

  getStats(): BasketRouterStats {
    const maxKnownVol = this.ranges.length > 0 ? this.ranges[this.ranges.length - 1].to : 0;
    return {
      rangeCount: this.ranges.length,
      maxKnownVol,
      cachedVols: this.volCache.size,
      source: this.source,
      upstreamsLoadedAt: this.upstreamsLoadedAt,
      upstreamsFresh: this.upstreamsLoadedAt > 0 && Date.now() - this.upstreamsLoadedAt < this.ttlMs,
    };
  }
}
