import { RuTrackerError } from "./errors";

export const DEFAULT_SITE_ORIGIN = "https://rutracker.org";
export const API_ORIGIN = "https://api.rutracker.cc";
export const API_BASE = "https://api.rutracker.cc/v1";
export const DEFAULT_MAGNET_TRACKER = "http://bt.t-ru.org/ann?magnet";

const INFO_HASH_RE = /^[a-f0-9]{40}$/i;

/**
 * Validates and normalizes the configured RuTracker site origin.
 * Only `https://` origins without embedded credentials are accepted.
 */
export function normalizeSiteOrigin(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_SITE_ORIGIN;

  let candidate = trimmed;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new RuTrackerError(`Invalid RuTracker Site Origin: "${trimmed}".`, {
      code: "INVALID_URL",
      hint: "Enter a valid HTTPS origin such as https://rutracker.org.",
    });
  }

  if (parsed.protocol !== "https:") {
    throw new RuTrackerError("RuTracker Site Origin must use HTTPS.", {
      code: "INVALID_URL",
      hint: "Use https://rutracker.org or an HTTPS RuTracker mirror.",
    });
  }
  if (parsed.username || parsed.password) {
    throw new RuTrackerError("RuTracker Site Origin must not contain embedded credentials.", {
      code: "INVALID_URL",
      hint: "Remove username/password from the Site Origin preference.",
    });
  }

  return parsed.origin;
}

/**
 * Validates an optional HTTP/HTTPS proxy URL and returns both the parsed URL and a credential-free display string.
 */
export function parseProxyUrl(raw?: string): { url: URL; display: string } | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new RuTrackerError(`Invalid Proxy URL: "${trimmed}".`, {
      code: "PROXY_ERROR",
      hint: "Use an HTTP or HTTPS proxy URL such as http://127.0.0.1:7890.",
    });
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new RuTrackerError(`Unsupported proxy protocol "${parsed.protocol}".`, {
      code: "PROXY_ERROR",
      hint: "Only HTTP and HTTPS proxies are supported (for example, http://127.0.0.1:7890).",
    });
  }

  const hostPort = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
  const authNote = parsed.username || parsed.password ? " (authenticated)" : "";
  return {
    url: parsed,
    display: `${parsed.protocol}//${hostPort}${authNote}`,
  };
}

export function getForumBase(siteOrigin = DEFAULT_SITE_ORIGIN): string {
  return `${siteOrigin}/forum`;
}

function getSiteHostname(siteOrigin = DEFAULT_SITE_ORIGIN): string {
  return new URL(siteOrigin).hostname.toLowerCase();
}

/** Hostnames allowed to receive RuTracker session/Cloudflare cookies and Referer headers. */
export function isCookieHost(hostname: string, siteOrigin = DEFAULT_SITE_ORIGIN): boolean {
  const h = hostname.trim().toLowerCase();
  const siteHost = getSiteHostname(siteOrigin);
  return h === siteHost || h.endsWith(`.${siteHost}`) || h === "rutracker.org" || h.endsWith(".rutracker.org");
}

/**
 * Resolves relative, protocol-relative, or full URLs against the RuTracker forum base.
 * Normalizes `www.` and upgrades `http://` to `https://` for known RuTracker origins.
 */
export function absolutizeUrl(input: string, siteOrigin = DEFAULT_SITE_ORIGIN, base?: string): string {
  const raw = input.trim();
  const forumBase = getForumBase(siteOrigin);
  const effectiveBase = base ?? `${forumBase}/`;
  if (!raw) return `${forumBase}/index.php`;

  let resolved: URL;
  if (raw.startsWith("//")) {
    resolved = new URL("https:" + raw);
  } else if (/^https?:\/\//i.test(raw)) {
    resolved = new URL(raw);
  } else if (raw.startsWith("?")) {
    resolved = new URL(`${forumBase}/index.php${raw}`);
  } else {
    resolved = new URL(raw, effectiveBase);
  }

  const host = resolved.hostname.toLowerCase();
  const siteHost = getSiteHostname(siteOrigin);
  if (host === `www.${siteHost}`) {
    resolved.hostname = siteHost;
    resolved.protocol = "https:";
  } else if (host === "www.rutracker.org") {
    resolved.hostname = "rutracker.org";
    resolved.protocol = "https:";
  } else if (host === siteHost || host === "rutracker.org" || host === "api.rutracker.cc") {
    resolved.protocol = "https:";
  }

  return resolved.toString();
}

export function isInfoHash(val: string): boolean {
  return INFO_HASH_RE.test(val.trim());
}

export function buildMagnetUrl(infoHash: string, title?: string): string {
  const clean = infoHash.trim().toUpperCase();
  if (!INFO_HASH_RE.test(clean)) {
    throw new RuTrackerError(`Invalid 40-hex BitTorrent infohash: "${infoHash}"`, {
      code: "INVALID_PARAM",
      hint: "Provide a 40-character hexadecimal SHA-1 infohash.",
    });
  }
  const parts = [`xt=urn:btih:${clean}`, `tr=${encodeURIComponent(DEFAULT_MAGNET_TRACKER)}`];
  if (title?.trim()) {
    parts.push(`dn=${encodeURIComponent(title.trim())}`);
  }
  return `magnet:?${parts.join("&")}`;
}

function parsePositiveInt(val: string | number): number | null {
  if (typeof val === "number") {
    return Number.isInteger(val) && val > 0 ? val : null;
  }
  const s = val.trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

export interface ParsedTopicInput {
  topic_id?: number;
  post_id?: number;
  info_hash?: string;
  start?: number;
}

export function tryParseTopicInput(ref: string | number): ParsedTopicInput | null {
  const direct = parsePositiveInt(ref);
  if (direct !== null) return { topic_id: direct };

  const s = String(ref).trim();
  if (!s) return null;

  if (INFO_HASH_RE.test(s)) {
    return { info_hash: s.toUpperCase() };
  }

  const magMatch = s.match(/xt=urn:btih:([a-f0-9]{40})/i);
  if (magMatch) {
    return { info_hash: magMatch[1].toUpperCase() };
  }

  const out: ParsedTopicInput = {};
  const tm = s.match(/[?&]t=(\d+)/i);
  if (tm) out.topic_id = Number(tm[1]);

  const pm = s.match(/[?&]p=(\d+)/i) || s.match(/#(\d+)$/);
  if (pm) out.post_id = Number(pm[1]);

  const hm = s.match(/[?&]h=([a-f0-9]{40})/i);
  if (hm) out.info_hash = hm[1].toUpperCase();

  const sm = s.match(/[?&]start=(\d+)/i);
  if (sm) out.start = Number(sm[1]);

  if (!out.topic_id && !out.post_id && !out.info_hash) {
    return null;
  }
  return out;
}

export function parseTopicInput(ref: string | number): ParsedTopicInput {
  const parsed = tryParseTopicInput(ref);
  if (parsed) return parsed;
  throw new RuTrackerError(`Invalid topic reference: "${String(ref).trim()}".`, {
    code: "INVALID_REF",
    hint: "Provide a numeric topic ID, 40-hex infohash, magnet link, or RuTracker viewtopic.php URL.",
  });
}

export function parseForumInput(ref: string | number): number | null {
  const direct = parsePositiveInt(ref);
  if (direct !== null) return direct;
  const s = String(ref).trim();
  const m = s.match(/[?&]f=(\d+)/i);
  if (m) {
    const n = Number(m[1]);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

export function buildViewForumUrl(
  forumId: number,
  opts?: { start?: number; sort?: number; order?: number; siteOrigin?: string },
): string {
  const params = new URLSearchParams();
  params.set("f", String(forumId));
  if (opts?.sort !== undefined) params.set("sort", String(opts.sort));
  if (opts?.order !== undefined) params.set("order", String(opts.order));
  if (opts?.start && opts.start > 0) params.set("start", String(opts.start));
  return `${getForumBase(opts?.siteOrigin)}/viewforum.php?${params.toString()}`;
}

export function buildTopicUrl(
  topicId: number,
  opts?: { start?: number; postId?: number; siteOrigin?: string },
): string {
  const forumBase = getForumBase(opts?.siteOrigin);
  if (opts?.postId && opts.postId > 0) {
    return `${forumBase}/viewtopic.php?p=${opts.postId}#${opts.postId}`;
  }
  const start = opts?.start && opts.start > 0 ? `&start=${opts.start}` : "";
  return `${forumBase}/viewtopic.php?t=${topicId}${start}`;
}

export function buildDlUrl(topicId: number, siteOrigin = DEFAULT_SITE_ORIGIN): string {
  return `${getForumBase(siteOrigin)}/dl.php?t=${topicId}`;
}

// ---------------------------------------------------------------------------
// Byte-size formatting & parsing
// ---------------------------------------------------------------------------

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  const rounded = idx === 0 ? Math.round(val) : Math.round(val * 100) / 100;
  return `${rounded} ${units[idx]}`;
}

export function parseSizeToBytes(raw: string | undefined | null): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/\u00a0/g, " ").trim();
  const m = cleaned.match(/([\d.,]+)\s*(PB|TB|GB|MB|KB|B|ТБ|ГБ|МБ|КБ|байт[аов]?|Б)(?!\p{L})/iu);
  if (!m) return undefined;
  const numStr = m[1].replace(/\s+/g, "").replace(/,/g, ".");
  const value = Number(numStr);
  if (!Number.isFinite(value) || value < 0) return undefined;
  const unit = m[2].toLowerCase();
  const mult: Record<string, number> = {
    b: 1,
    б: 1,
    kb: 1024,
    кб: 1024,
    mb: 1024 ** 2,
    мб: 1024 ** 2,
    gb: 1024 ** 3,
    гб: 1024 ** 3,
    tb: 1024 ** 4,
    тб: 1024 ** 4,
    pb: 1024 ** 5,
  };
  if (unit.startsWith("байт")) return Math.round(value);
  const factor = mult[unit];
  return factor ? Math.round(value * factor) : undefined;
}

// ---------------------------------------------------------------------------
// Date normalization (RuTracker Russian short months, ISO, Unix, relative)
// ---------------------------------------------------------------------------

const MONTH_MAP: Record<string, number> = {
  янв: 1,
  января: 1,
  фев: 2,
  февраля: 2,
  мар: 3,
  марта: 3,
  апр: 4,
  апреля: 4,
  май: 5,
  мая: 5,
  июн: 6,
  июня: 6,
  июл: 7,
  июля: 7,
  авг: 8,
  августа: 8,
  сен: 9,
  сент: 9,
  сентября: 9,
  окт: 10,
  октября: 10,
  ноя: 11,
  нояб: 11,
  ноября: 11,
  дек: 12,
  декабря: 12,
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const MSK_OFFSET_MS = 3 * 3600 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatUtcPartsIso(ms: number): string {
  const d = new Date(ms);
  return (
    `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}Z`
  );
}

function formatMskPartsIso(ms: number): string {
  const d = new Date(ms + MSK_OFFSET_MS);
  return (
    `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}+03:00`
  );
}

export interface DateParseOptions {
  nowMs?: number;
  defaultTz?: "msk" | "utc";
}

export function parseRuTrackerDateMs(
  raw: string | number,
  optsOrNow: number | DateParseOptions = Date.now(),
): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return raw > 1e11 ? Math.floor(raw) : Math.floor(raw * 1000);
  }

  const s = raw.replace(/\u00a0/g, " ").trim();
  if (!s) return null;

  if (/^\d{9,13}$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n) && n > 0) {
      return n > 1e11 ? n : n * 1000;
    }
  }

  const nowMs = typeof optsOrNow === "number" ? optsOrNow : (optsOrNow.nowMs ?? Date.now());
  const defaultTz = typeof optsOrNow === "number" ? "msk" : (optsOrNow.defaultTz ?? "msk");
  const tzSuffix = defaultTz === "utc" ? "Z" : "+03:00";
  const tzOffsetMs = defaultTz === "utc" ? 0 : MSK_OFFSET_MS;

  const iso = s.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?(Z|[+-]\d{2}:?\d{2})?$/i,
  );
  if (iso) {
    const [, yyyy, mo, dd, hhRaw, mmRaw, ssRaw, fracRaw, tzRaw] = iso;
    const hh = hhRaw ? pad2(Number(hhRaw)) : "00";
    const mm = mmRaw ? pad2(Number(mmRaw)) : "00";
    const ss = ssRaw ? pad2(Number(ssRaw)) : "00";
    const frac = fracRaw ? "." + fracRaw.slice(0, 3) : "";
    let tz = tzRaw ? tzRaw.toUpperCase() : tzSuffix;
    if (/^[+-]\d{4}$/.test(tz)) {
      tz = tz.slice(0, 3) + ":" + tz.slice(3);
    }
    const t = Date.parse(`${yyyy}-${mo}-${dd}T${hh}:${mm}:${ss}${frac}${tz}`);
    return Number.isNaN(t) ? null : t;
  }

  const rtMatch = s.match(/^(\d{1,2})[-\s]+([а-яёa-z]+)[-\s]+(\d{2,4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/i);
  if (rtMatch) {
    const dd = Number(rtMatch[1]);
    const mo = MONTH_MAP[rtMatch[2].toLowerCase()];
    let yyyy = Number(rtMatch[3]);
    if (yyyy < 100) yyyy += 2000;
    const hh = rtMatch[4] ? Number(rtMatch[4]) : 0;
    const mm = rtMatch[5] ? Number(rtMatch[5]) : 0;
    const ss = rtMatch[6] ? Number(rtMatch[6]) : 0;
    if (!mo || dd < 1 || dd > 31) return null;
    return Date.UTC(yyyy, mo - 1, dd, hh, mm, ss) - tzOffsetMs;
  }

  const rel = s.match(/^(сегодня|вчера)(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/i);
  if (rel) {
    const nowMsk = new Date(nowMs + MSK_OFFSET_MS);
    const isYesterday = rel[1].toLowerCase() === "вчера";
    const hh = rel[2] ? Number(rel[2]) : 0;
    const mm = rel[3] ? Number(rel[3]) : 0;
    const ss = rel[4] ? Number(rel[4]) : 0;
    return (
      Date.UTC(nowMsk.getUTCFullYear(), nowMsk.getUTCMonth(), nowMsk.getUTCDate() - (isYesterday ? 1 : 0), hh, mm, ss) -
      MSK_OFFSET_MS
    );
  }

  const dmy = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmy) {
    const dd = Number(dmy[1]);
    const mo = Number(dmy[2]);
    let yyyy = Number(dmy[3]);
    if (yyyy < 100) yyyy += 2000;
    const hh = dmy[4] ? Number(dmy[4]) : 0;
    const mm = dmy[5] ? Number(dmy[5]) : 0;
    const ss = dmy[6] ? Number(dmy[6]) : 0;
    if (mo < 1 || mo > 12 || dd < 1 || dd > 31) return null;
    return Date.UTC(yyyy, mo - 1, dd, hh, mm, ss) - tzOffsetMs;
  }

  return null;
}

export function formatDateIso(
  raw: string | number | undefined | null,
  opts?: { defaultTz?: "msk" | "utc"; dateOnly?: boolean; nowMs?: number },
): string | undefined {
  if (raw === undefined || raw === null) return undefined;

  if (typeof raw === "number") {
    const ms = parseRuTrackerDateMs(raw);
    if (ms === null) return undefined;
    if (opts?.dateOnly) return formatUtcPartsIso(ms).slice(0, 10);
    return opts?.defaultTz === "msk" ? formatMskPartsIso(ms) : formatUtcPartsIso(ms);
  }

  const s = raw.replace(/\u00a0/g, " ").trim();
  if (!s) return undefined;

  if (/^\d{9,13}$/.test(s)) {
    const ms = parseRuTrackerDateMs(s);
    if (ms === null) return undefined;
    if (opts?.dateOnly) return formatUtcPartsIso(ms).slice(0, 10);
    return opts?.defaultTz === "msk" ? formatMskPartsIso(ms) : formatUtcPartsIso(ms);
  }

  const defaultTz = opts?.defaultTz ?? "msk";
  const nowMs = opts?.nowMs ?? Date.now();
  const hasTime = /\d{1,2}:\d{2}/.test(s);

  const ms = parseRuTrackerDateMs(s, { nowMs, defaultTz });
  if (ms === null) return undefined;

  if (opts?.dateOnly || !hasTime) {
    const d = new Date(ms + (defaultTz === "utc" ? 0 : MSK_OFFSET_MS));
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }

  const hasUtcExplicit = /(?:Z|[+-]00:?00)$/i.test(s);
  if (hasUtcExplicit || defaultTz === "utc") {
    return formatUtcPartsIso(ms);
  }
  return formatMskPartsIso(ms);
}

/** Upgrades known RuTracker image-host thumbnail URLs to full-resolution URLs while preserving fallback. */
export function normalizeFastpicUrl(rawUrl: string): { primary: string; fallback?: string } {
  const trimmed = rawUrl.trim();
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();

    if ((host.endsWith(".fastpic.org") || host.endsWith(".fastpic.ru")) && u.pathname.includes("/thumb/")) {
      const upgraded = new URL(u.toString());
      upgraded.protocol = "https:";
      upgraded.pathname = upgraded.pathname.replace("/thumb/", "/big/");
      return { primary: upgraded.toString(), fallback: trimmed };
    }

    if (host === "imageban.ru" || host.endsWith(".imageban.ru")) {
      const ibMatch = u.pathname.match(/^\/thumbs\/(\d{4})\.(\d{2})\.(\d{2})\/(.+)$/i);
      if (ibMatch) {
        const upgraded = new URL(u.toString());
        upgraded.protocol = "https:";
        upgraded.pathname = `/out/${ibMatch[1]}/${ibMatch[2]}/${ibMatch[3]}/${ibMatch[4]}`;
        return { primary: upgraded.toString(), fallback: trimmed };
      }
    }

    const bamHostMatch = host.match(/^thumbs(\d+)\.imagebam\.com$/i);
    if (bamHostMatch) {
      const bamPathMatch = u.pathname.match(/^(.+)_t\.(\w+)$/i);
      if (bamPathMatch) {
        const upgraded = new URL(u.toString());
        upgraded.protocol = "https:";
        upgraded.hostname = `images${bamHostMatch[1]}.imagebam.com`;
        upgraded.pathname = `${bamPathMatch[1]}_o.${bamPathMatch[2]}`;
        return { primary: upgraded.toString(), fallback: trimmed };
      }
    }
  } catch {
    // ignore malformed URL
  }
  return { primary: trimmed };
}
