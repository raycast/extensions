import { getPreferenceValues } from "@raycast/api";
import { createAbortError, raceWithAbort, sleepWithAbort } from "../lib/async";
import { BasketRouter } from "../lib/baskets";
import {
  type ActiveCookieResolution,
  type CookieSummary,
  StickyCookieJar,
  type StoredAccountMeta,
  computeAuthFingerprint,
  deriveDeviceIdFromInputs,
  extractWbaasMeta,
  getActiveBearerToken,
  getCookieFileStatStamp,
  getDefaultUserAgent,
  getOrCreatePersistentDeviceId,
  hasAntibotCookies,
  isAuthenticatedSession,
  loadStoredSession,
  resolveActiveCookies,
  saveCookieOverlay,
  saveStoredSession,
  summarizeCookies,
  updateStoredAccountMeta,
} from "../lib/cookies";
import {
  ANTIBOT_RECOVERY_HINT,
  type CooldownStatus,
  type WbCooldownScope,
  assertNoActiveCooldown,
  clearCooldownState,
  getCooldownStatus,
  setCooldownState,
} from "../lib/cooldown";
import { WbError, parseLosslessJson, redactSecrets } from "../lib/format";
import { DEFAULT_MOSCOW_DEST, assertAllowedWbUrl, tryNormalizeGeoDest } from "../lib/urls";
import type { ExtensionPreferences, TlsBrowserProfile, TransportDetectionSnapshot } from "../types/wildberries";
import {
  type HeaderTuple,
  type TransportResponse,
  detectTransports,
  resolveEffectiveTlsBrowser,
  sendViaTransport,
} from "./transport";

export const DEFAULT_SPA_VERSION = "14.35.0";
export const DEFAULT_HTTP_TIMEOUT_MS = 18_000;
const MAX_REDIRECTS = 5;
const DEFAULT_WBAAS_COOLDOWN_MS = 5 * 60_000;
const DEFAULT_AUTH_COOLDOWN_MS = 5 * 60_000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 90_000;
const MAX_MEMORY_CACHE_ENTRIES = 160;

export type WbRequestLane = "search" | "api" | "account" | "cdn";

export type WbEndpointClass =
  "cdn" | "public_service" | "internal_public" | "internal_auth" | "lk_wildberries" | "lk_wb";

export interface WbRequestOptions {
  url: string;
  method?: "GET" | "POST" | "HEAD";
  lane?: WbRequestLane;
  headers?: Record<string, string>;
  body?: string | Record<string, unknown> | unknown[];
  timeoutMs?: number;
  requireAuth?: boolean;
  requireWbaas?: boolean;
  allowCookies?: boolean;
  allowBearer?: boolean;
  responseType?: "json" | "text";
  cacheTtlMs?: number;
  allowHttpStatuses?: readonly number[];
  signal?: AbortSignal;
}

export interface WbHttpResponse<T = unknown> {
  status: number;
  finalUrl: string;
  headers: Record<string, string>;
  data: T;
  rawText: string;
  fromCache: boolean;
  tier: TransportResponse["tier"];
  endpointClass: WbEndpointClass;
}

export interface LocalClientStatus {
  cookies: CookieSummary;
  transport: TransportDetectionSnapshot;
  cooldown: CooldownStatus;
  memoryCacheSize: number;
  effectiveDest: number;
  deviceIdReady: boolean;
  uaMismatchWarning?: string;
  baskets: ReturnType<BasketRouter["getStats"]>;
}

const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

const PUBLIC_SERVICE_HOSTS: ReadonlySet<string> = new Set([
  "suppliers-shipment-2.wildberries.ru",
  "questions.wildberries.ru",
  "pin.wb.ru",
  "reviews-reasons.wb.ru",
  "reviews-sum.wildberries.ru",
  "ug-bt.wildberries.ru",
  "identical-products.wildberries.ru",
  "feedbacks1.wb.ru",
  "feedbacks2.wb.ru",
]);

const INTERNAL_AUTH_PREFIXES = [
  "/__internal/cart-storage-api/",
  "/__internal/basket-api/",
  "/__internal/favs-storage-api/",
  "/__internal/chat-prod/",
  "/webapi/",
];

const INTERNAL_PUBLIC_PREFIXES = [
  "/__internal/search/",
  "/__internal/u-search/",
  "/__internal/card/",
  "/__internal/u-card/",
  "/__internal/catalog/",
  "/__internal/u-catalog/",
  "/__internal/suggests/",
  "/__internal/u-suggests/",
  "/__internal/recom/",
  "/__internal/u-recom/",
  "/__internal/meta/",
  "/__internal/search-tags/",
  "/__internal/u-search-tags/",
  "/__internal/banners/",
  "/__internal/site-path/",
  "/__internal/pharma-",
];

const LANE_MIN_DELAY_MS: Record<WbRequestLane, number> = {
  search: 750,
  api: 140,
  account: 120,
  cdn: 25,
};

function isCdnHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === "wbbasket.ru" ||
    h.endsWith(".wbbasket.ru") ||
    h === "geobasket.ru" ||
    h.endsWith(".geobasket.ru") ||
    h === "wbstatic.net" ||
    h.endsWith(".wbstatic.net")
  );
}

/** Classifies a Wildberries URL into its domain-specific auth & header policy class. */
export function classifyWbEndpoint(parsed: URL): WbEndpointClass {
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();

  if (isCdnHost(host)) return "cdn";

  if (
    PUBLIC_SERVICE_HOSTS.has(host) ||
    /^feedback-view-\d+\.wb\.ru$/.test(host) ||
    (host === "feedback-bt.wildberries.ru" && pathname.startsWith("/feedback/api/v2/host"))
  ) {
    return "public_service";
  }

  if (host === "www.wildberries.ru" || host === "wildberries.ru") {
    if (INTERNAL_AUTH_PREFIXES.some((p) => pathname.startsWith(p))) {
      return "internal_auth";
    }
    if (INTERNAL_PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) {
      return "internal_public";
    }
    return "internal_public";
  }

  if (host.endsWith(".wildberries.ru")) {
    return "lk_wildberries";
  }

  return "lk_wb";
}

function inferDefaultLane(endpointClass: WbEndpointClass, parsed: URL): WbRequestLane {
  if (endpointClass === "cdn") return "cdn";
  const pathname = parsed.pathname.toLowerCase();
  if (endpointClass === "internal_public") {
    if (
      pathname.includes("/search") ||
      pathname.includes("/catalog") ||
      pathname.includes("/recom") ||
      pathname.includes("/banners")
    ) {
      return "search";
    }
    return "api";
  }
  if (endpointClass === "public_service") return "api";
  return "account";
}

function extractChromeMajorFromUa(ua: string): number {
  const m = ua.match(/\b(?:Edg|Chrome)\/(\d{2,3})\b/i);
  if (m) {
    const n = Number.parseInt(m[1], 10);
    if (Number.isInteger(n) && n >= 90 && n <= 999) return n;
  }
  return 149;
}

function buildChromeSecChUa(ua: string): string {
  const major = extractChromeMajorFromUa(ua);
  const brand = /\bEdg\/\d+/i.test(ua) ? "Microsoft Edge" : "Google Chrome";
  return `"Chromium";v="${major}", "Not.A/Brand";v="24", "${brand}";v="${major}"`;
}

function parseRetryAfterMs(headers: Record<string, string>): number | undefined {
  const val = headers["retry-after"];
  if (!val) return undefined;
  const trimmed = val.trim();
  if (/^\d+$/.test(trimmed)) {
    const sec = Number.parseInt(trimmed, 10);
    if (Number.isFinite(sec) && sec > 0) return Math.min(sec * 1000, 10 * 60_000);
  }
  const dt = Date.parse(trimmed);
  if (Number.isFinite(dt) && dt > Date.now()) {
    return Math.min(dt - Date.now(), 10 * 60_000);
  }
  return undefined;
}

function stripCrossOriginHeaders(headers: Record<string, string>): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (
      lower === "cookie" ||
      lower === "authorization" ||
      lower === "deviceid" ||
      lower === "x-wbaas-token" ||
      lower === "wbx-token" ||
      lower === "origin" ||
      lower === "referer"
    ) {
      continue;
    }
    cleaned[k] = v;
  }
  return cleaned;
}

/** Detects Wildberries WBAAS anti-bot challenges without false positives on ordinary 200/404 `server: wbaas` headers. */
export function looksLikeWbaasChallenge(status: number, headers: Record<string, string>, bodySnippet: string): boolean {
  if (status === 498) return true;

  const server = (headers["server"] || "").toLowerCase();
  const contentType = (headers["content-type"] || "").toLowerCase();
  const wbaasHdr = headers["x-wbaas-token"];

  if (status === 403) {
    if (wbaasHdr !== undefined) return true;
    if (
      server.includes("wbaas") &&
      (!bodySnippet.trim() || /__wbaas\/challenges|data-req-uuid|x_wbaas_token|<html/i.test(bodySnippet))
    ) {
      return true;
    }
    if (/__wbaas\/challenges|data-req-uuid|x_wbaas_token/i.test(bodySnippet)) {
      return true;
    }
    return false;
  }

  if (
    status === 200 &&
    contentType.includes("text/html") &&
    /__wbaas\/challenges|wbaas_challenge|data-req-uuid/i.test(bodySnippet)
  ) {
    return true;
  }

  return false;
}

function getApplicableCooldownScopes(
  lane: WbRequestLane,
  endpointClass: WbEndpointClass,
  requireAuth: boolean,
): WbCooldownScope[] {
  if (lane === "cdn" || endpointClass === "cdn") {
    return [];
  }
  const scopes: WbCooldownScope[] = ["rate_limit"];
  if (endpointClass === "internal_public" || endpointClass === "internal_auth") {
    scopes.push("wbaas");
  }
  if (
    requireAuth ||
    lane === "account" ||
    endpointClass === "internal_auth" ||
    endpointClass === "lk_wildberries" ||
    endpointClass === "lk_wb"
  ) {
    scopes.push("auth");
  }
  return scopes;
}

interface RequestSessionSnapshot {
  epoch: number;
  source: ActiveCookieResolution["source"];
  sourceFp: string;
  importedAt?: string;
  prefsKey: string;
}

interface MemoryCacheEntry {
  expiresAt: number;
  response: WbHttpResponse<unknown>;
}

export class WildberriesHttpClient {
  private readonly cookieJar = new StickyCookieJar();
  private readonly memoryCache = new Map<string, MemoryCacheEntry>();
  private readonly inFlightGets = new Map<string, Promise<WbHttpResponse<unknown>>>();
  private readonly laneLastCompleted = new Map<WbRequestLane, number>();
  private readonly basketRouter = new BasketRouter();

  private activeResolution: ActiveCookieResolution | null = null;
  private activeBearerToken: string | undefined;
  private activeDeviceId = "";
  private activeAuthFp = "";
  private activePrefsKey = "";
  private inFlightSessionLoad: Promise<void> | null = null;
  private sessionEpoch = 0;

  get baskets(): BasketRouter {
    return this.basketRouter;
  }

  private readPrefs(): ExtensionPreferences {
    return getPreferenceValues<ExtensionPreferences>();
  }

  private computePrefsKey(prefs: ExtensionPreferences): string {
    const fileStamp = getCookieFileStatStamp(prefs.cookieFilePath);
    return [
      prefs.sessionCookies || "",
      prefs.cookieFilePath || "",
      fileStamp,
      prefs.transportMode || "auto",
      prefs.tlsBrowser || "firefox",
      prefs.tlsModulePath || "",
      prefs.curlImpersonatePath || "",
      prefs.proxyUrl || "",
      prefs.userAgent || "",
      prefs.geoDest || "",
    ].join("\0");
  }

  async reloadSession(signal?: AbortSignal): Promise<void> {
    this.sessionEpoch += 1;
    const epoch = this.sessionEpoch;
    const prefs = this.readPrefs();
    const prefsKey = this.computePrefsKey(prefs);

    const loadTask = (async () => {
      const resolution = await resolveActiveCookies(prefs);
      const persistentFallback = await getOrCreatePersistentDeviceId();
      if (epoch !== this.sessionEpoch) return;

      const prevFp = this.activeAuthFp;
      const nextFp = computeAuthFingerprint(prefs, resolution);

      this.activeResolution = resolution;
      this.activePrefsKey = prefsKey;
      this.activeAuthFp = nextFp;
      this.cookieJar.replaceAll(resolution.cookies);
      this.activeBearerToken = resolution.bearerToken || getActiveBearerToken(resolution.cookies);
      this.activeDeviceId = deriveDeviceIdFromInputs(resolution.sessionId, resolution.cookies, persistentFallback);

      if (resolution.routeMapping) {
        this.basketRouter.seedFromRouteMapping(resolution.routeMapping);
      }

      if (prevFp && prevFp !== nextFp) {
        this.memoryCache.clear();
      }
    })();

    loadTask.catch(() => {});
    this.inFlightSessionLoad = loadTask;
    try {
      await raceWithAbort(loadTask, signal);
    } finally {
      if (this.inFlightSessionLoad === loadTask) {
        this.inFlightSessionLoad = null;
      }
    }
  }

  async ensureSessionLoaded(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw createAbortError(signal);
    const prefs = this.readPrefs();
    const prefsKey = this.computePrefsKey(prefs);
    if (this.activeResolution && this.activePrefsKey === prefsKey) {
      return;
    }
    if (this.inFlightSessionLoad) {
      await raceWithAbort(this.inFlightSessionLoad, signal);
      if (this.activeResolution && this.activePrefsKey === prefsKey) {
        return;
      }
    }
    await this.reloadSession(signal);
  }

  /**
   * Immediately invalidates the active session epoch before any cookie import/clear write
   * so in-flight responses from older requests cannot overwrite fresh cookies or overlays.
   */
  invalidateSession(): void {
    this.sessionEpoch += 1;
    this.activePrefsKey = "";
    this.memoryCache.clear();
  }

  clearMemoryCache(): void {
    this.memoryCache.clear();
  }

  getDeviceId(): string {
    return this.activeDeviceId;
  }

  getEffectiveDest(): number {
    const prefs = this.readPrefs();
    const fromPref = tryNormalizeGeoDest(prefs.geoDest);
    if (fromPref !== null) return fromPref;
    const fromGeo = tryNormalizeGeoDest(this.activeResolution?.geo?.dest);
    if (fromGeo !== null) return fromGeo;
    const dests = this.activeResolution?.geo?.destinations;
    if (Array.isArray(dests) && dests.length > 0) {
      const last = tryNormalizeGeoDest(dests[dests.length - 1]);
      if (last !== null) return last;
    }
    return DEFAULT_MOSCOW_DEST;
  }

  private getEffectiveUaAndProfile(prefs: ExtensionPreferences): {
    userAgent: string;
    tlsBrowser: TlsBrowserProfile;
    uaMismatchWarning?: string;
  } {
    const rawWbaas = this.cookieJar.get("x_wbaas_token");
    const wbaasMeta = rawWbaas ? extractWbaasMeta(rawWbaas) : null;
    const prefUa = prefs.userAgent?.trim() || undefined;
    const bundleUa = this.activeResolution?.userAgent?.trim() || undefined;

    let uaMismatchWarning: string | undefined;
    if (prefUa && wbaasMeta?.userAgent && prefUa !== wbaasMeta.userAgent) {
      uaMismatchWarning =
        "Custom User-Agent differs from the User-Agent signed inside x_wbaas_token; Wildberries may return HTTP 498. Clear Custom User-Agent to auto-match.";
    }

    // Priority: explicit Custom User-Agent pref -> signed UA inside x_wbaas_token -> bundle UA -> profile default
    const explicitUa = prefUa || wbaasMeta?.userAgent || bundleUa;
    const tlsBrowser = resolveEffectiveTlsBrowser(prefs.tlsBrowser, explicitUa);
    const userAgent = explicitUa || getDefaultUserAgent(tlsBrowser);

    return {
      userAgent,
      tlsBrowser,
      ...(uaMismatchWarning ? { uaMismatchWarning } : {}),
    };
  }

  private getDiagnosticTag(prefs: ExtensionPreferences): {
    transportSummary: string;
    cookieSourceLabel: string;
    diagSuffix: string;
  } {
    const { userAgent } = this.getEffectiveUaAndProfile(prefs);
    const transport = detectTransports(prefs, userAgent, this.activeResolution?.proxy);
    const cookieSourceLabel = this.activeResolution?.sourceLabel || "None (Guest Mode)";
    const transportSummary = transport.activeDetail;
    return {
      transportSummary,
      cookieSourceLabel,
      diagSuffix: ` [Transport: ${transportSummary} · Cookies: ${cookieSourceLabel}]`,
    };
  }

  async isAuthenticatedLocally(signal?: AbortSignal): Promise<boolean> {
    await this.ensureSessionLoaded(signal);
    return isAuthenticatedSession({
      cookies: this.cookieJar.toArray(),
      bearerToken: this.activeBearerToken,
    });
  }

  async hasUsableWbaas(signal?: AbortSignal): Promise<boolean> {
    await this.ensureSessionLoaded(signal);
    return hasAntibotCookies(this.cookieJar.toArray());
  }

  async getStatusLocal(signal?: AbortSignal): Promise<LocalClientStatus> {
    await this.ensureSessionLoaded(signal);
    const prefs = this.readPrefs();
    const { userAgent, uaMismatchWarning } = this.getEffectiveUaAndProfile(prefs);
    const resolution = this.activeResolution ?? (await resolveActiveCookies(prefs));
    const cookies = summarizeCookies(resolution, this.cookieJar.toArray(), this.activeBearerToken);
    const transport = detectTransports(prefs, userAgent, resolution.proxy);
    let cooldown = await getCooldownStatus();

    // Auto-clear stale cooldown if sourceFp changed (including guest <-> cookie transitions)
    if (cooldown.active && cooldown.sourceFp !== undefined && cooldown.sourceFp !== resolution.sourceFp) {
      await clearCooldownState();
      cooldown = { active: false, remainingSec: 0 };
    }

    return {
      cookies,
      transport,
      cooldown,
      memoryCacheSize: this.memoryCache.size,
      effectiveDest: this.getEffectiveDest(),
      deviceIdReady: Boolean(this.activeDeviceId),
      ...(uaMismatchWarning ? { uaMismatchWarning } : {}),
      baskets: this.basketRouter.getStats(),
    };
  }

  async persistVerifiedAccountMeta(meta: StoredAccountMeta): Promise<void> {
    if (this.activeResolution) {
      this.activeResolution = { ...this.activeResolution, account: meta };
    }
    await updateStoredAccountMeta(meta);
  }

  private assertAuthenticatedSync(prefs: ExtensionPreferences): string {
    const cookies = this.cookieJar.toArray();
    const bundle = { cookies, bearerToken: this.activeBearerToken };
    const bearer = getActiveBearerToken(bundle);
    if (bearer) return bearer;
    if (isAuthenticatedSession(bundle)) return "";

    const hadToken = Boolean(this.activeBearerToken || cookies.some((c) => c.name === "wbid-sdk-access-token"));
    const { diagSuffix } = this.getDiagnosticTag(prefs);
    throw new WbError(
      `${hadToken ? "Wildberries access token has expired." : "Wildberries account authentication is required for this section."}${diagSuffix}`,
      {
        code: hadToken ? "AUTH_EXPIRED" : "AUTH_REQUIRED",
        hint: "Sign in to https://www.wildberries.ru/ in any desktop browser, copy fresh cookies (including wbid-sdk-access-token), and run Import Cookies from Clipboard.",
      },
    );
  }

  private assertWbaasAvailableSync(prefs: ExtensionPreferences, url: string): void {
    const cookies = this.cookieJar.toArray();
    if (hasAntibotCookies(cookies)) return;

    const rawWbaas = cookies.find((c) => c.name === "x_wbaas_token")?.value;
    const meta = rawWbaas ? extractWbaasMeta(rawWbaas) : null;
    const { diagSuffix } = this.getDiagnosticTag(prefs);
    const msg = meta?.expired
      ? `Wildberries anti-bot cookie x_wbaas_token expired at ${meta.expiresAt || "an earlier time"}.${diagSuffix}`
      : `Wildberries anti-bot cookie x_wbaas_token is missing; live catalog and cart requests require it.${diagSuffix}`;

    throw new WbError(msg, {
      code: "ANTIBOT_BLOCKED",
      url,
      hint: ANTIBOT_RECOVERY_HINT,
    });
  }

  private buildOrderedHeaders(params: {
    url: string;
    parsed: URL;
    method: string;
    endpointClass: WbEndpointClass;
    requireAuth: boolean;
    allowCookies?: boolean;
    allowBearer?: boolean;
    callerHeaders: Record<string, string>;
    inferredContentType?: string;
    bearerToken?: string;
    userAgent: string;
    tlsBrowser: TlsBrowserProfile;
  }): HeaderTuple[] {
    const {
      url,
      parsed,
      method,
      endpointClass,
      requireAuth,
      allowCookies,
      allowBearer,
      callerHeaders,
      inferredContentType,
      bearerToken,
      userAgent,
      tlsBrowser,
    } = params;

    const effectiveBearer = allowBearer === false ? undefined : bearerToken;
    const cookiesEnabled = allowCookies !== false;
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.toLowerCase();
    const upperMethod = method.toUpperCase();

    const headers: HeaderTuple[] = [];
    const seen = new Set<string>();
    const push = (name: string, value: string | undefined) => {
      if (!value) return;
      const lower = name.toLowerCase();
      if (seen.has(lower)) return;
      seen.add(lower);
      headers.push([name, value]);
    };

    const callerHas = (name: string): boolean => {
      const lower = name.toLowerCase();
      return Object.keys(callerHeaders).some((k) => k.toLowerCase() === lower);
    };

    push("User-Agent", userAgent);
    push("Accept", callerHas("accept") ? undefined : "*/*");
    push("Accept-Language", "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7");
    push("Accept-Encoding", "gzip, deflate, br, zstd");

    // Chrome Client Hints ONLY for Chrome family — NEVER send on Firefox
    if (tlsBrowser === "chrome") {
      push("Sec-CH-UA", buildChromeSecChUa(userAgent));
      push("Sec-CH-UA-Mobile", "?0");
      push("Sec-CH-UA-Platform", process.platform === "darwin" ? '"macOS"' : '"Windows"');
    }

    if (endpointClass === "cdn") {
      // Strictly isolated: ZERO Cookie, ZERO Authorization, ZERO Referer/Origin/deviceid
      for (const [k, v] of Object.entries(callerHeaders)) {
        const lower = k.toLowerCase();
        if (
          lower === "cookie" ||
          lower === "authorization" ||
          lower === "referer" ||
          lower === "origin" ||
          lower === "deviceid"
        ) {
          continue;
        }
        push(k, v);
      }
      return headers;
    }

    if (endpointClass === "public_service") {
      push("Origin", "https://www.wildberries.ru");
      push("Referer", "https://www.wildberries.ru/");
      if (host === "suppliers-shipment-2.wildberries.ru") {
        push("X-Client-Name", "site");
      } else if (host === "questions.wildberries.ru") {
        push("X-Service-Name", "site");
      }
      if (inferredContentType && !callerHas("content-type")) {
        push("Content-Type", inferredContentType);
      }
      if ((requireAuth || allowBearer === true) && effectiveBearer) {
        push("Authorization", `Bearer ${effectiveBearer}`);
      }
      push("Sec-Fetch-Dest", "empty");
      push("Sec-Fetch-Mode", "cors");
      push("Sec-Fetch-Site", host.endsWith(".wildberries.ru") ? "same-site" : "cross-site");
      for (const [k, v] of Object.entries(callerHeaders)) push(k, v);
      return headers;
    }

    if (endpointClass === "internal_public" || endpointClass === "internal_auth") {
      push("Referer", "https://www.wildberries.ru/");
      if (upperMethod !== "GET" && upperMethod !== "HEAD") {
        push("Origin", "https://www.wildberries.ru");
      }
      push("deviceid", this.activeDeviceId);
      push("x-spa-version", DEFAULT_SPA_VERSION);
      push("x-requested-with", "XMLHttpRequest");
      if (
        pathname.startsWith("/__internal/cart-storage-api/") ||
        pathname.startsWith("/__internal/favs-storage-api/")
      ) {
        push("Wb-AppType", "site");
      }
      if (inferredContentType && !callerHas("content-type")) {
        push("Content-Type", inferredContentType);
      }
      if ((endpointClass === "internal_auth" || requireAuth || allowBearer === true) && effectiveBearer) {
        push("Authorization", `Bearer ${effectiveBearer}`);
      }
      if (cookiesEnabled) {
        const cookieHeader = this.cookieJar.getCookieString(url);
        if (cookieHeader) push("Cookie", cookieHeader);
      }
      push("Sec-Fetch-Dest", "empty");
      push("Sec-Fetch-Mode", "cors");
      push("Sec-Fetch-Site", "same-origin");
      for (const [k, v] of Object.entries(callerHeaders)) push(k, v);
      return headers;
    }

    if (endpointClass === "lk_wildberries") {
      push("Origin", "https://www.wildberries.ru");
      push("Referer", "https://www.wildberries.ru/");
      if (effectiveBearer) {
        push("Authorization", `Bearer ${effectiveBearer}`);
      }
      if (host === "wb-balance.wildberries.ru") {
        push("site-locale", "ru");
      } else if (host === "astro.wildberries.ru") {
        push("wb-apptype", "site");
      }
      if (inferredContentType && !callerHas("content-type")) {
        push("Content-Type", inferredContentType);
      }
      if (cookiesEnabled) {
        const cookieHeader = this.cookieJar.getCookieString(url);
        if (cookieHeader) push("Cookie", cookieHeader);
      }
      push("Sec-Fetch-Dest", "empty");
      push("Sec-Fetch-Mode", "cors");
      push("Sec-Fetch-Site", "same-site");
      for (const [k, v] of Object.entries(callerHeaders)) push(k, v);
      return headers;
    }

    // `lk_wb` (`user-data-syncer.wb.ru`, etc.) — Bearer JWT only, ZERO cookies
    push("Origin", "https://www.wildberries.ru");
    push("Referer", "https://www.wildberries.ru/");
    if (effectiveBearer) {
      push("Authorization", `Bearer ${effectiveBearer}`);
    }
    if (host === "user-data-syncer.wb.ru") {
      push("Wb-AppType", "site");
    }
    if (inferredContentType && !callerHas("content-type")) {
      push("Content-Type", inferredContentType);
    }
    push("Sec-Fetch-Dest", "empty");
    push("Sec-Fetch-Mode", "cors");
    push("Sec-Fetch-Site", "cross-site");
    for (const [k, v] of Object.entries(callerHeaders)) push(k, v);
    return headers;
  }

  private isSessionSnapshotCurrentSync(snapshot: RequestSessionSnapshot): boolean {
    if (this.sessionEpoch !== snapshot.epoch) return false;
    if ((this.activeResolution?.source ?? "none") !== snapshot.source) return false;
    if ((this.activeResolution?.sourceFp ?? "") !== snapshot.sourceFp) return false;
    if (this.activeResolution?.importedAt !== snapshot.importedAt) return false;
    if (this.computePrefsKey(this.readPrefs()) !== snapshot.prefsKey) return false;
    return true;
  }

  private async persistMutatedCookies(snapshot: RequestSessionSnapshot): Promise<void> {
    if (!this.isSessionSnapshotCurrentSync(snapshot)) return;
    const res = this.activeResolution;
    if (!res) return;
    const cookies = this.cookieJar.toArray();
    const updatedBearer = getActiveBearerToken(cookies) || this.activeBearerToken;

    try {
      if (res.source === "local_storage") {
        const existing = await loadStoredSession();
        if (!this.isSessionSnapshotCurrentSync(snapshot)) return;
        const currentStamp = existing?.importedAt || existing?.updatedAt;
        if (!existing || currentStamp !== snapshot.importedAt) {
          // Another command imported or cleared LocalStorage while this request was in-flight
          this.invalidateSession();
          return;
        }
        this.activeBearerToken = updatedBearer;
        await saveStoredSession({
          ...existing,
          cookies,
          ...(updatedBearer ? { bearerToken: updatedBearer } : {}),
          updatedAt: new Date().toISOString(),
        });
      } else if ((res.source === "preference" || res.source === "cookie_file") && res.sourceFp) {
        const liveRes = await resolveActiveCookies(this.readPrefs());
        if (!this.isSessionSnapshotCurrentSync(snapshot)) return;
        if (liveRes.source !== snapshot.source || liveRes.sourceFp !== snapshot.sourceFp) {
          // Session source changed externally (e.g. clipboard import or updated Cookie File)
          this.invalidateSession();
          return;
        }
        this.activeBearerToken = updatedBearer;
        await saveCookieOverlay(res.sourceFp, cookies, updatedBearer);
      }
    } catch {
      // Best-effort cookie rotation persistence
    }
  }

  private async paceLane(lane: WbRequestLane, signal?: AbortSignal): Promise<void> {
    const minDelay = LANE_MIN_DELAY_MS[lane];
    const last = this.laneLastCompleted.get(lane) ?? 0;
    if (last <= 0 || minDelay <= 0) return;
    const jitter = Math.floor(Math.random() * Math.min(80, Math.round(minDelay * 0.25)));
    const waitMs = last + minDelay + jitter - Date.now();
    if (waitMs > 0) {
      await sleepWithAbort(waitMs, signal);
    }
  }

  private setMemoryCache(key: string, response: WbHttpResponse<unknown>, ttlMs: number): void {
    if (ttlMs <= 0) return;
    if (this.memoryCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
      const oldest = this.memoryCache.keys().next().value;
      if (oldest !== undefined) this.memoryCache.delete(oldest);
    }
    this.memoryCache.set(key, { expiresAt: Date.now() + ttlMs, response });
  }

  async request<T = unknown>(opts: WbRequestOptions): Promise<WbHttpResponse<T>> {
    if (opts.signal?.aborted) throw createAbortError(opts.signal);

    await this.ensureSessionLoaded(opts.signal);
    const requestSession: RequestSessionSnapshot = {
      epoch: this.sessionEpoch,
      source: this.activeResolution?.source ?? "none",
      sourceFp: this.activeResolution?.sourceFp ?? "",
      importedAt: this.activeResolution?.importedAt,
      prefsKey: this.activePrefsKey,
    };

    const method = (opts.method || "GET").trim().toUpperCase() as "GET" | "POST" | "HEAD";
    const initialParsed = assertAllowedWbUrl(opts.url);
    const endpointClass = classifyWbEndpoint(initialParsed);
    const lane = opts.lane ?? inferDefaultLane(endpointClass, initialParsed);
    const prefs = this.readPrefs();

    const needsAuth =
      opts.allowBearer === false
        ? false
        : opts.requireAuth !== undefined
          ? opts.requireAuth
          : endpointClass === "internal_auth" || endpointClass === "lk_wildberries" || endpointClass === "lk_wb";
    const needsWbaas =
      opts.allowCookies === false
        ? false
        : opts.requireWbaas !== undefined
          ? opts.requireWbaas
          : endpointClass === "internal_public" || endpointClass === "internal_auth";

    let bearerToken: string | undefined;
    if (opts.allowBearer === false) {
      bearerToken = undefined;
    } else if (needsAuth) {
      bearerToken = this.assertAuthenticatedSync(prefs);
    } else if (endpointClass === "internal_public" || opts.allowBearer === true) {
      bearerToken = getActiveBearerToken({
        cookies: this.cookieJar.toArray(),
        bearerToken: this.activeBearerToken,
      });
    }

    if (needsWbaas) {
      this.assertWbaasAvailableSync(prefs, initialParsed.origin + initialParsed.pathname);
    }

    const { transportSummary, cookieSourceLabel } = this.getDiagnosticTag(prefs);
    const scopes = getApplicableCooldownScopes(lane, endpointClass, needsAuth);
    if (scopes.length > 0) {
      await assertNoActiveCooldown(initialParsed.origin + initialParsed.pathname, {
        sourceFp: this.activeResolution?.sourceFp,
        transportSummary,
        cookieSourceLabel,
        scopes,
      });
    }

    const responseType = opts.responseType ?? "json";
    const dedupeKey =
      method === "GET"
        ? `${this.activeAuthFp}|${method}|${initialParsed.toString()}|${needsAuth ? 1 : 0}|${responseType}`
        : undefined;

    if (dedupeKey && opts.cacheTtlMs && opts.cacheTtlMs > 0) {
      const hit = this.memoryCache.get(dedupeKey);
      if (hit && hit.expiresAt > Date.now()) {
        return { ...(hit.response as WbHttpResponse<T>), fromCache: true };
      }
      if (hit) this.memoryCache.delete(dedupeKey);
    }

    if (dedupeKey) {
      const existing = this.inFlightGets.get(dedupeKey);
      if (existing) {
        return (await raceWithAbort(existing, opts.signal)) as WbHttpResponse<T>;
      }
    }

    const wireCall = (callerSignal?: AbortSignal) =>
      this.executeWireRequest<T>({
        prefs,
        initialUrl: initialParsed.toString(),
        method,
        lane,
        requireAuth: needsAuth,
        allowCookies: opts.allowCookies,
        allowBearer: opts.allowBearer,
        bearerToken,
        callerHeaders: opts.headers ?? {},
        body: opts.body,
        timeoutMs: opts.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS,
        responseType,
        allowHttpStatuses: opts.allowHttpStatuses,
        requestSession,
        signal: callerSignal,
      });

    if (dedupeKey) {
      // StrictMode safety: shared deduplicated GET runs WITHOUT caller's AbortSignal
      const shared = wireCall(undefined);
      shared
        .then((res) => {
          if (
            this.isSessionSnapshotCurrentSync(requestSession) &&
            opts.cacheTtlMs &&
            opts.cacheTtlMs > 0 &&
            res.status === 200
          ) {
            this.setMemoryCache(dedupeKey, res as WbHttpResponse<unknown>, opts.cacheTtlMs);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (this.inFlightGets.get(dedupeKey) === shared) {
            this.inFlightGets.delete(dedupeKey);
          }
        });
      this.inFlightGets.set(dedupeKey, shared as Promise<WbHttpResponse<unknown>>);
      return raceWithAbort(shared, opts.signal);
    }

    return wireCall(opts.signal);
  }

  private async executeWireRequest<T>(params: {
    prefs: ExtensionPreferences;
    initialUrl: string;
    method: "GET" | "POST" | "HEAD";
    lane: WbRequestLane;
    requireAuth: boolean;
    allowCookies?: boolean;
    allowBearer?: boolean;
    bearerToken?: string;
    callerHeaders: Record<string, string>;
    body?: WbRequestOptions["body"];
    timeoutMs: number;
    responseType: "json" | "text";
    allowHttpStatuses?: readonly number[];
    requestSession: RequestSessionSnapshot;
    signal?: AbortSignal;
  }): Promise<WbHttpResponse<T>> {
    await this.paceLane(params.lane, params.signal);

    const { userAgent, tlsBrowser } = this.getEffectiveUaAndProfile(params.prefs);
    const proxyUrl = params.prefs.proxyUrl?.trim() || this.activeResolution?.proxy?.trim() || undefined;
    const { cookieSourceLabel, diagSuffix } = this.getDiagnosticTag(params.prefs);

    let currentUrl = params.initialUrl;
    let currentMethod: "GET" | "POST" | "HEAD" = params.method;
    let currentCallerHeaders = { ...params.callerHeaders };
    let currentBearer = params.bearerToken;

    let serializedBody: string | undefined;
    let inferredContentType: string | undefined;
    if (currentMethod !== "GET" && currentMethod !== "HEAD" && params.body !== undefined) {
      if (typeof params.body === "string") {
        serializedBody = params.body;
      } else {
        serializedBody = JSON.stringify(params.body);
        inferredContentType = "application/json";
      }
    }

    const deadline = Date.now() + Math.max(1_000, params.timeoutMs);

    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) {
          throw new WbError(`Request timed out after ${Math.round(params.timeoutMs / 1000)}s.`, {
            code: "NETWORK_ERROR",
            url: currentUrl,
          });
        }
        const parsed = assertAllowedWbUrl(currentUrl);
        const hopClass = classifyWbEndpoint(parsed);
        const orderedHeaders = this.buildOrderedHeaders({
          url: currentUrl,
          parsed,
          method: currentMethod,
          endpointClass: hopClass,
          requireAuth: params.requireAuth,
          allowCookies: params.allowCookies,
          allowBearer: params.allowBearer,
          callerHeaders: currentCallerHeaders,
          inferredContentType,
          bearerToken: currentBearer,
          userAgent,
          tlsBrowser,
        });

        const resp = await sendViaTransport(params.prefs, {
          url: currentUrl,
          method: currentMethod,
          headers: orderedHeaders,
          body: serializedBody,
          timeoutMs: remainingMs,
          proxyUrl,
          tlsBrowser,
          signal: params.signal,
        });

        if (
          this.isSessionSnapshotCurrentSync(params.requestSession) &&
          params.allowCookies !== false &&
          hopClass !== "cdn" &&
          hopClass !== "public_service" &&
          resp.rawSetCookies.length > 0
        ) {
          const absorbed = this.cookieJar.absorbResponseCookies(resp.rawSetCookies, currentUrl, resp.status);
          if (absorbed.mutated && this.isSessionSnapshotCurrentSync(params.requestSession)) {
            await this.persistMutatedCookies(params.requestSession);
          }
        }

        if (REDIRECT_STATUSES.has(resp.status) && hop < MAX_REDIRECTS) {
          const location = resp.headers["location"];
          if (location) {
            const nextUrlStr = new URL(location, currentUrl).toString();
            const nextParsed = assertAllowedWbUrl(nextUrlStr);

            if (nextParsed.origin !== parsed.origin) {
              currentCallerHeaders = stripCrossOriginHeaders(currentCallerHeaders);
              const nextClass = classifyWbEndpoint(nextParsed);
              if (nextClass === "cdn" || nextClass === "public_service") {
                currentBearer = undefined;
              }
            }

            if (resp.status === 303 || ((resp.status === 301 || resp.status === 302) && currentMethod === "POST")) {
              currentMethod = "GET";
              serializedBody = undefined;
              inferredContentType = undefined;
              for (const key of Object.keys(currentCallerHeaders)) {
                if (key.toLowerCase() === "content-type") {
                  delete currentCallerHeaders[key];
                }
              }
            }

            currentUrl = nextParsed.toString();
            continue;
          }
        }

        const snippet = resp.body.slice(0, 400);
        const allowed = params.allowHttpStatuses?.includes(resp.status) ?? false;

        if (looksLikeWbaasChallenge(resp.status, resp.headers, snippet) && hopClass !== "cdn") {
          if (this.isSessionSnapshotCurrentSync(params.requestSession)) {
            await setCooldownState({
              cooldownMs: DEFAULT_WBAAS_COOLDOWN_MS,
              scope: "wbaas",
              code: "ANTIBOT_BLOCKED",
              message: `Wildberries WBAAS anti-bot challenge (HTTP ${resp.status}) on ${parsed.hostname}.`,
              sourceFp: this.activeResolution?.sourceFp,
              transportSummary: `${resp.tier} (${tlsBrowser})`,
              cookieSourceLabel,
            });
          }
          if (!allowed) {
            throw new WbError(
              `Wildberries WBAAS anti-bot blocked request (HTTP ${resp.status}) on ${parsed.origin}${parsed.pathname}.${diagSuffix}`,
              {
                code: "ANTIBOT_BLOCKED",
                status: resp.status,
                url: parsed.origin + parsed.pathname,
                retryAfterMs: DEFAULT_WBAAS_COOLDOWN_MS,
                hint: ANTIBOT_RECOVERY_HINT,
              },
            );
          }
        }

        if (resp.status === 429 && hopClass !== "cdn") {
          const retryMs = parseRetryAfterMs(resp.headers) ?? DEFAULT_RATE_LIMIT_COOLDOWN_MS;
          if (this.isSessionSnapshotCurrentSync(params.requestSession)) {
            await setCooldownState({
              cooldownMs: retryMs,
              scope: "rate_limit",
              code: "RATE_LIMITED",
              message: `HTTP 429 Too Many Requests on ${parsed.hostname}.`,
              sourceFp: this.activeResolution?.sourceFp,
              transportSummary: `${resp.tier} (${tlsBrowser})`,
              cookieSourceLabel,
            });
          }
          if (!allowed) {
            throw new WbError(
              `Wildberries rate-limited request (HTTP 429) on ${parsed.origin}${parsed.pathname}.${diagSuffix}`,
              {
                code: "RATE_LIMITED",
                status: 429,
                url: parsed.origin + parsed.pathname,
                retryAfterMs: retryMs,
                hint: `Wait ${Math.ceil(retryMs / 1000)}s before retrying.`,
              },
            );
          }
        }

        if (resp.status === 401 && params.requireAuth) {
          if (this.isSessionSnapshotCurrentSync(params.requestSession)) {
            await setCooldownState({
              cooldownMs: DEFAULT_AUTH_COOLDOWN_MS,
              scope: "auth",
              code: "AUTH_EXPIRED",
              message: `HTTP 401 Unauthorized on ${parsed.hostname}${parsed.pathname}.`,
              sourceFp: this.activeResolution?.sourceFp,
              transportSummary: `${resp.tier} (${tlsBrowser})`,
              cookieSourceLabel,
            });
          }
          if (!allowed) {
            throw new WbError(
              `Wildberries rejected authorization (HTTP 401) on ${parsed.origin}${parsed.pathname}.${diagSuffix}`,
              {
                code: "AUTH_EXPIRED",
                status: 401,
                url: parsed.origin + parsed.pathname,
                retryAfterMs: DEFAULT_AUTH_COOLDOWN_MS,
                hint: "Your Wildberries session or Bearer JWT has expired. Refresh wildberries.ru in your browser and run Import Cookies from Clipboard.",
              },
            );
          }
        }

        if (!allowed && (resp.status < 200 || resp.status >= 300)) {
          const code =
            resp.status === 404
              ? "NOT_FOUND"
              : resp.status === 400 || resp.status === 422
                ? "BAD_REQUEST"
                : resp.status === 403
                  ? hopClass === "internal_public" || hopClass === "internal_auth"
                    ? "ANTIBOT_BLOCKED"
                    : "AUTH_EXPIRED"
                  : "UPSTREAM_ERROR";
          const safeSnippet = redactSecrets(snippet.replace(/\s+/g, " ").trim().slice(0, 200));
          throw new WbError(
            `Wildberries returned HTTP ${resp.status} for ${parsed.origin}${parsed.pathname}${safeSnippet ? `: ${safeSnippet}` : ""}${diagSuffix}`,
            {
              code,
              status: resp.status,
              url: parsed.origin + parsed.pathname,
              hint:
                resp.status === 403 && (hopClass === "internal_public" || hopClass === "internal_auth")
                  ? ANTIBOT_RECOVERY_HINT
                  : undefined,
            },
          );
        }

        let data: unknown;
        if (params.responseType === "text") {
          data = resp.body;
        } else {
          const trimmed = resp.body.trim();
          if (!trimmed) {
            data = null;
          } else {
            try {
              data = parseLosslessJson(trimmed);
            } catch (err) {
              if (allowed) {
                data = resp.body;
              } else {
                throw new WbError(
                  `Failed to parse JSON response from ${parsed.origin}${parsed.pathname} (HTTP ${resp.status}).`,
                  {
                    code: "PARSE_ERROR",
                    status: resp.status,
                    url: parsed.origin + parsed.pathname,
                    cause: err,
                  },
                );
              }
            }
          }
        }

        return {
          status: resp.status,
          finalUrl: currentUrl,
          headers: resp.headers,
          data: data as T,
          rawText: resp.body,
          fromCache: false,
          tier: resp.tier,
          endpointClass: hopClass,
        };
      }

      throw new WbError(`Exceeded maximum redirect hops (${MAX_REDIRECTS}) for ${params.initialUrl}.`, {
        code: "UPSTREAM_ERROR",
      });
    } finally {
      this.laneLastCompleted.set(params.lane, Date.now());
    }
  }

  async getJson<T = unknown>(
    url: string,
    opts?: Omit<WbRequestOptions, "url" | "method" | "responseType">,
  ): Promise<T> {
    const res = await this.request<T>({ ...opts, url, method: "GET", responseType: "json" });
    return res.data;
  }

  async postJson<T = unknown>(
    url: string,
    body?: WbRequestOptions["body"],
    opts?: Omit<WbRequestOptions, "url" | "method" | "body" | "responseType">,
  ): Promise<T> {
    const res = await this.request<T>({ ...opts, url, method: "POST", body, responseType: "json" });
    return res.data;
  }

  async ensureBasketUpstreams(signal?: AbortSignal): Promise<boolean> {
    return this.basketRouter.loadUpstreams(
      (url) =>
        this.getJson(url, {
          lane: "cdn",
          requireAuth: false,
          requireWbaas: false,
          cacheTtlMs: 6 * 60 * 60_000,
        }),
      { signal },
    );
  }
}

let clientSingleton: WildberriesHttpClient | null = null;

export function getWildberriesClient(): WildberriesHttpClient {
  if (!clientSingleton) {
    clientSingleton = new WildberriesHttpClient();
  }
  return clientSingleton;
}
