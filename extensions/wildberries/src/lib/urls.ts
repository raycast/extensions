import { WbError } from "./format";

export const ALLOWED_WB_HOST_SUFFIXES = [
  "wildberries.ru",
  "wb.ru",
  "wbbasket.ru",
  "wbstatic.net",
  "geobasket.ru",
  "wb.tech",
] as const;

export const ALLOWED_IMAGE_SUFFIXES = ["wbbasket.ru", "wbstatic.net", "geobasket.ru"] as const;

export const DEFAULT_MOSCOW_DEST = -1257786;
export const FEEDBACK_STATIC_MODULO = 14_400_000;
export const DEFAULT_FEEDBACK_STATIC_HOST = "feedback01.wbbasket.ru";
export const REVIEWS_SUMMARY_URL = "https://reviews-sum.wildberries.ru/sum-users-api/w/api/v1/summary";

export type WbProductImageSize = "big" | "c516x688" | "c246x328";
export type WbFeedbackPhotoVariant = "fs" | "ms";
export type WbFeedbackVideoFile = "preview.webp" | "index.m3u8";

const ALLOWED_PRODUCT_IMAGE_SIZES: ReadonlySet<string> = new Set<WbProductImageSize>(["big", "c516x688", "c246x328"]);

function hasControlOrNullChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}
const BACKSLASH_OR_ENCODED_RE = /\\|%5c/i;
const RAW_TRAVERSAL_RE = /(?:^|\/)\.\.(?:\/|$)|%2e%2e|%252e/i;

/** Hard-blocked destructive/checkout/payment/logout path patterns (defense-in-depth). */
const BLOCKED_MUTATION_PATH_PATTERNS: readonly RegExp[] = [
  /(?:^|\/)orders?\/(?:create|submit|confirm)(?:\/|$)/,
  /(?:^|\/)(?:make|create|submit)[-_]?order(?:\/|$)/,
  /(?:^|\/)(?:buy[-_]?now|one[-_]?click|checkout|confirm)(?:\/|$)/,
  /(?:^|\/)lk\/basket\/order(?:\/|$)/,
  /(?:^|\/)(?:pay|payments?|sbp|transfers?|withdraw(?:al)?)(?:\/|$)/,
  /(?:^|\/)wallet\/(?:transfer|withdraw|topup|top-up|pay)(?:\/|$)/,
  /(?:^|\/)card\/(?:pay|bind)(?:\/|$)/,
  /(?:^|\/)(?:log|sign)[-_]?out(?:\/|$)/,
  /(?:^|\/)(?:account|profile|user)\/delete(?:\/|$)/,
  /(?:^|\/)(?:oauth\/)?revoke(?:\/|$)/,
];

function safeDecodeOnce(input: string): string {
  try {
    return decodeURIComponent(input);
  } catch {
    return input.replace(/%[0-9a-fA-F]{2}/g, (hex) => {
      try {
        return decodeURIComponent(hex);
      } catch {
        return hex;
      }
    });
  }
}

export function isAllowedWbHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (!h || h.length > 253 || hasControlOrNullChar(h) || h.includes("..")) {
    return false;
  }
  if (!/^[a-z0-9.-]+$/.test(h) || h.startsWith(".") || h.endsWith(".")) {
    return false;
  }
  return ALLOWED_WB_HOST_SUFFIXES.some((suffix) => h === suffix || h.endsWith(`.${suffix}`));
}

export function isAllowedImageUrl(rawUrl: string | undefined | null): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) {
      return false;
    }
    const h = u.hostname.toLowerCase();
    return ALLOWED_IMAGE_SUFFIXES.some((suffix) => h === suffix || h.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

/**
 * Validates that a URL is strictly HTTPS, has no embedded credentials or non-443 port,
 * points to an allowlisted Wildberries host, and blocks checkout/payment/logout routes
 * and path traversal sequences.
 */
export function assertAllowedWbUrl(rawUrl: string): URL {
  if (typeof rawUrl !== "string") {
    throw new WbError("URL must be a string.", { code: "BAD_REQUEST" });
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new WbError("Empty URL.", { code: "BAD_REQUEST" });
  }
  if (hasControlOrNullChar(trimmed) || /%00/i.test(trimmed)) {
    throw new WbError("URL contains forbidden null or control characters.", { code: "BAD_REQUEST" });
  }
  if (BACKSLASH_OR_ENCODED_RE.test(trimmed)) {
    throw new WbError("URL contains forbidden backslash characters.", { code: "BAD_REQUEST" });
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch (err) {
    throw new WbError(`Invalid URL: ${trimmed}`, { code: "BAD_REQUEST", cause: err });
  }

  if (parsed.protocol !== "https:") {
    throw new WbError(`Only HTTPS URLs are allowed (got "${parsed.protocol}").`, {
      code: "FORBIDDEN_ORIGIN",
      url: parsed.origin + parsed.pathname,
    });
  }
  if (parsed.username || parsed.password) {
    throw new WbError("Embedded URL credentials are not allowed.", {
      code: "FORBIDDEN_ORIGIN",
      url: parsed.origin + parsed.pathname,
    });
  }
  if (parsed.port && parsed.port !== "443") {
    throw new WbError(`Explicit non-443 port is not allowed (${parsed.origin}).`, {
      code: "FORBIDDEN_ORIGIN",
      url: parsed.origin + parsed.pathname,
    });
  }
  if (!isAllowedWbHost(parsed.hostname)) {
    throw new WbError(`Host "${parsed.hostname}" is outside the Wildberries allowlist.`, {
      code: "FORBIDDEN_ORIGIN",
      url: parsed.origin + parsed.pathname,
    });
  }

  const afterScheme = trimmed.slice(trimmed.indexOf("://") + 3);
  const slashIdx = afterScheme.indexOf("/");
  const rawPathAndRest = slashIdx >= 0 ? afterScheme.slice(slashIdx) : "/";
  const rawPathOnly = rawPathAndRest.split(/[?#]/, 1)[0] || "/";
  const decoded1 = safeDecodeOnce(rawPathOnly);
  const decoded2 = safeDecodeOnce(decoded1);

  for (const candidate of [rawPathOnly, parsed.pathname, decoded1, decoded2]) {
    if (
      hasControlOrNullChar(candidate) ||
      BACKSLASH_OR_ENCODED_RE.test(candidate) ||
      RAW_TRAVERSAL_RE.test(candidate)
    ) {
      throw new WbError("URL path contains forbidden traversal or encoded dot-segment sequence.", {
        code: "FORBIDDEN_ACTION",
        url: parsed.origin + parsed.pathname,
      });
    }
    const norm = candidate
      .replace(/\\/g, "/")
      .replace(/\/{2,}/g, "/")
      .toLowerCase();
    for (const pattern of BLOCKED_MUTATION_PATH_PATTERNS) {
      if (pattern.test(norm)) {
        throw new WbError(`Blocked restricted Wildberries path "${parsed.pathname}".`, {
          code: "FORBIDDEN_ACTION",
          url: parsed.origin + parsed.pathname,
          hint: "Checkout, payment, wallet transfer, logout, and account-deletion endpoints are permanently disabled.",
        });
      }
    }
  }

  return parsed;
}

function parsePositiveSafeInt(raw: string | number): number | null {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  const trimmed = raw.trim();
  if (!/^\d{4,15}$/.test(trimmed)) return null;
  const num = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function parseAnyPositiveSafeInt(raw: string | number): number | null {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  const trimmed = raw.trim();
  if (!/^\d{1,15}$/.test(trimmed)) return null;
  const num = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

/**
 * Attempts to extract a Wildberries product `nmId` from a numeric ID (4–15 digits),
 * `wildberries.ru/catalog/<nmId>/...` URL, basket CDN URL, or `?nm=` / `?nmId=` query param.
 * Returns `null` when the input is a free-text search query rather than a product URL or article ID.
 */
export function tryExtractNmId(input: number | string | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") {
    return Number.isSafeInteger(input) && input > 0 ? input : null;
  }
  const trimmed = input.trim();
  if (!trimmed) return null;

  const direct = parsePositiveSafeInt(trimmed);
  if (direct !== null) return direct;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (!isAllowedWbHost(parsed.hostname)) return null;
    } catch {
      return null;
    }
  }

  const catalogMatch = trimmed.match(/\/catalog\/(\d{4,15})(?:\/|$|\?|#)/i);
  if (catalogMatch) {
    return parsePositiveSafeInt(catalogMatch[1]);
  }

  const basketMatch = trimmed.match(/\/vol\d+\/part\d+\/(\d{4,15})(?:\/|$|\?)/i);
  if (basketMatch) {
    return parsePositiveSafeInt(basketMatch[1]);
  }

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes("wildberries.ru")) {
    try {
      const u = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed.replace(/^\/+/, "")}`);
      const qNm = u.searchParams.get("nm") || u.searchParams.get("nmId") || u.searchParams.get("nmID");
      if (qNm) {
        const first = qNm.split(/[;,]/, 1)[0];
        return parsePositiveSafeInt(first);
      }
    } catch {
      // ignore non-URL text
    }
  }

  return null;
}

/** Extracts a Wildberries product `nmId` or throws `WbError(BAD_REQUEST)`. */
export function extractNmId(input: number | string): number {
  const id = tryExtractNmId(input);
  if (id !== null) return id;
  throw new WbError(`Invalid Wildberries product URL or article ID: "${String(input)}"`, {
    code: "BAD_REQUEST",
    hint: "Provide a numeric article ID (e.g. 262201234) or a wildberries.ru/catalog/<nmId>/detail.aspx URL.",
  });
}

export function extractSellerId(input: number | string): number {
  const direct = parseAnyPositiveSafeInt(input);
  if (direct !== null) return direct;

  if (typeof input === "string") {
    const trimmed = input.trim();
    const pathMatch = trimmed.match(/\/(?:sellers?|supplier-by-id)\/(\d{1,12})(?:\.json|\/|$|\?|#)/i);
    if (pathMatch) {
      const id = parseAnyPositiveSafeInt(pathMatch[1]);
      if (id !== null) return id;
    }
    try {
      const u = new URL(
        trimmed.startsWith("http") ? trimmed : `https://www.wildberries.ru/${trimmed.replace(/^\/+/, "")}`,
      );
      const qSup = u.searchParams.get("supplier") || u.searchParams.get("supplierId");
      if (qSup) {
        const id = parseAnyPositiveSafeInt(qSup);
        if (id !== null) return id;
      }
    } catch {
      // ignore
    }
  }

  throw new WbError(`Invalid Wildberries seller ID or URL: "${String(input)}"`, {
    code: "BAD_REQUEST",
    hint: "Provide a numeric seller ID or a wildberries.ru/seller/<id> URL.",
  });
}

export function buildProductUrl(nmId: number | string): string {
  const id = extractNmId(nmId);
  return `https://www.wildberries.ru/catalog/${id}/detail.aspx`;
}

export function buildSellerUrl(sellerId: number | string): string {
  const id = extractSellerId(sellerId);
  return `https://www.wildberries.ru/seller/${id}`;
}

export function buildBrandUrl(slugOrId: string | number): string {
  const cleaned = String(slugOrId)
    .trim()
    .replace(/^\/+|\/+$/g, "");
  if (!cleaned || hasControlOrNullChar(cleaned) || cleaned.includes("..")) {
    throw new WbError(`Invalid brand slug or ID: "${String(slugOrId)}"`, { code: "BAD_REQUEST" });
  }
  return `https://www.wildberries.ru/brands/${encodeURIComponent(cleaned)}`;
}

export function buildSearchWebUrl(query: string): string {
  return `https://www.wildberries.ru/catalog/0/search.aspx?search=${encodeURIComponent(query.trim())}`;
}

export function computeVolPart(nmId: number): { vol: number; part: number } {
  const id = parseAnyPositiveSafeInt(nmId);
  if (id === null) {
    throw new WbError(`Invalid nmId for vol/part calculation: ${String(nmId)}`, { code: "BAD_REQUEST" });
  }
  return {
    vol: Math.floor(id / 100_000),
    part: Math.floor(id / 1_000),
  };
}

export interface FeedbackStaticCoords {
  imtId: string;
  shardId: number;
  vol: number;
  part: number;
}

function normalizePositiveUint64String(raw: number | bigint | string, label: string): { big: bigint; str: string } {
  try {
    let big: bigint;
    if (typeof raw === "bigint") {
      big = raw;
    } else if (typeof raw === "number") {
      if (!Number.isSafeInteger(raw) || raw <= 0) throw new Error("not a positive safe integer");
      big = BigInt(raw);
    } else {
      const trimmed = String(raw).trim();
      if (!/^\d{1,20}$/.test(trimmed)) throw new Error("not digits");
      big = BigInt(trimmed);
    }
    if (big <= 0n || big > 0xffff_ffff_ffff_ffffn) throw new Error("out of uint64 range");
    return { big, str: big.toString() };
  } catch (err) {
    throw new WbError(`Invalid ${label}: "${String(raw)}"`, {
      code: "BAD_REQUEST",
      cause: err,
    });
  }
}

function normalizeBasketHost(basketHost: string): string {
  const cleaned = basketHost
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();
  if (!cleaned || !isAllowedWbHost(cleaned)) {
    throw new WbError(`Invalid or disallowed basket host: "${basketHost}"`, {
      code: "FORBIDDEN_ORIGIN",
    });
  }
  return cleaned;
}

export function computeFeedbackStaticCoords(imtId: number | bigint | string): FeedbackStaticCoords {
  const { big, str } = normalizePositiveUint64String(imtId, "imtId");
  const shardId = Number(big % BigInt(FEEDBACK_STATIC_MODULO));
  return {
    imtId: str,
    shardId,
    vol: Math.floor(shardId / 100_000),
    part: Math.floor(shardId / 1_000),
  };
}

export function buildFeedbackStaticUrl(
  imtId: number | bigint | string,
  host = DEFAULT_FEEDBACK_STATIC_HOST,
  lang = "ru",
  locale = "ru",
): string {
  const cleanHost = normalizeBasketHost(host);
  const { imtId: id, shardId, vol, part } = computeFeedbackStaticCoords(imtId);
  const safeLang = /^[a-z]{2}$/i.test(lang.trim()) ? lang.trim().toLowerCase() : "ru";
  const safeLocale = /^[a-z]{2}$/i.test(locale.trim()) ? locale.trim().toLowerCase() : "ru";
  return `https://${cleanHost}/vol${vol}/part${part}/${shardId}/reviews/v1/${safeLang}/${safeLocale}/imt/list/date/${id}.json`;
}

export function buildFeedbackTagsUrl(
  imtId: number | bigint | string,
  host = DEFAULT_FEEDBACK_STATIC_HOST,
  lang = "ru",
  locale = "ru",
): string {
  const cleanHost = normalizeBasketHost(host);
  const { imtId: id, shardId, vol, part } = computeFeedbackStaticCoords(imtId);
  const safeLang = /^[a-z]{2}$/i.test(lang.trim()) ? lang.trim().toLowerCase() : "ru";
  const safeLocale = /^[a-z]{2}$/i.test(locale.trim()) ? locale.trim().toLowerCase() : "ru";
  return `https://${cleanHost}/vol${vol}/part${part}/${shardId}/reviews/v1/${safeLang}/${safeLocale}/imt/tags/${id}.json`;
}

export function buildFeedbackPinUrl(imtId: number | bigint | string): string {
  const { str } = normalizePositiveUint64String(imtId, "imtId");
  return `https://pin.wb.ru/pin-user-api/api/v1/pin/w/card/${str}`;
}

export function buildQuestionsUrl(
  imtId: number | bigint | string,
  take = 30,
  skip = 0,
  opts?: { onlyCount?: boolean },
): string {
  const { str } = normalizePositiveUint64String(imtId, "imtId");
  if (opts?.onlyCount) {
    return `https://questions.wildberries.ru/api/v1/questions?imtId=${str}&onlyCount=true`;
  }
  const safeTake = Math.min(30, Math.max(1, Number.isFinite(take) ? Math.trunc(take) : 30));
  const safeSkip = Math.max(0, Number.isFinite(skip) ? Math.trunc(skip) : 0);
  return `https://questions.wildberries.ru/api/v1/questions?imtId=${str}&take=${safeTake}&skip=${safeSkip}`;
}

export function buildSupplierInfoUrl(supplierId: number | string, curr = "RUB"): string {
  const id = extractSellerId(supplierId);
  const safeCurr = /^[A-Za-z]{3}$/.test(curr.trim()) ? curr.trim().toUpperCase() : "RUB";
  return `https://suppliers-shipment-2.wildberries.ru/api/v1/suppliers/${id}?curr=${safeCurr}`;
}

export function buildSupplierLegalUrl(supplierId: number | string): string {
  const id = extractSellerId(supplierId);
  return `https://static-basket-01.wbbasket.ru/vol0/data/supplier-by-id/${id}.json`;
}

export function buildProductImageUrl(
  basketHost: string,
  nmId: number,
  index = 1,
  size: WbProductImageSize = "big",
): string {
  const host = normalizeBasketHost(basketHost);
  const { vol, part } = computeVolPart(nmId);
  const idx = Math.trunc(index);
  if (!Number.isFinite(idx) || idx < 1 || idx > 100) {
    throw new WbError(`Invalid product image index: ${String(index)}.`, { code: "BAD_REQUEST" });
  }
  if (!ALLOWED_PRODUCT_IMAGE_SIZES.has(size)) {
    throw new WbError(`Invalid product image size: "${String(size)}".`, { code: "BAD_REQUEST" });
  }
  return `https://${host}/vol${vol}/part${part}/${nmId}/images/${size}/${idx}.webp`;
}

export function buildProductCardJsonUrl(basketHost: string, nmId: number, lang = "ru"): string {
  const host = normalizeBasketHost(basketHost);
  const { vol, part } = computeVolPart(nmId);
  const cleanLang = /^[a-z]{2}$/i.test(lang.trim()) ? lang.trim().toLowerCase() : "ru";
  return `https://${host}/vol${vol}/part${part}/${nmId}/info/${cleanLang}/card.json`;
}

export function buildPriceHistoryUrl(basketHost: string, nmId: number): string {
  const host = normalizeBasketHost(basketHost);
  const { vol, part } = computeVolPart(nmId);
  return `https://${host}/vol${vol}/part${part}/${nmId}/info/price-history.json`;
}

export function buildProductSellersJsonUrl(basketHost: string, nmId: number): string {
  const host = normalizeBasketHost(basketHost);
  const { vol, part } = computeVolPart(nmId);
  return `https://${host}/vol${vol}/part${part}/${nmId}/info/sellers.json`;
}

function parseFeedbackMediaKey(rawKey: string): { shardPadded: string; uuid: string } | null {
  const trimmed = String(rawKey ?? "")
    .trim()
    .replace(/^\/+/, "");
  const m = trimmed.match(/^(\d{1,3})\/([A-Za-z0-9_-]{8,128})$/);
  if (!m) return null;
  const shardNum = Number.parseInt(m[1], 10);
  if (!Number.isFinite(shardNum) || shardNum < 0 || shardNum > 999) return null;
  return {
    shardPadded: String(shardNum).padStart(2, "0"),
    uuid: m[2],
  };
}

export function buildFeedbackPhotoUrl(key: string, variant: WbFeedbackPhotoVariant = "fs"): string | null {
  const parsed = parseFeedbackMediaKey(key);
  if (!parsed) return null;
  const safeVariant: WbFeedbackPhotoVariant = variant === "ms" ? "ms" : "fs";
  return `https://feedback-${parsed.shardPadded}.wbbasket.ru/${parsed.uuid}/${safeVariant}.webp`;
}

export function buildFeedbackVideoUrl(videoId: string, file: WbFeedbackVideoFile = "preview.webp"): string | null {
  const parsed = parseFeedbackMediaKey(videoId);
  if (!parsed) return null;
  const safeFile: WbFeedbackVideoFile = file === "index.m3u8" ? "index.m3u8" : "preview.webp";
  return `https://videofeedback${parsed.shardPadded}.wbbasket.ru/${parsed.uuid}/${safeFile}`;
}

export function tryNormalizeGeoDest(dest: number | string | null | undefined): number | null {
  if (dest === null || dest === undefined || dest === "") return null;
  let num: number;
  if (typeof dest === "number") {
    num = dest;
  } else {
    const trimmed = String(dest).trim();
    if (!/^-?\d{1,12}$/.test(trimmed)) return null;
    num = Number.parseInt(trimmed, 10);
  }
  if (!Number.isSafeInteger(num) || num === 0 || Math.abs(num) > 9_999_999_999) {
    return null;
  }
  return num;
}

export function normalizeGeoDest(dest: number | string | null | undefined): number {
  const parsed = tryNormalizeGeoDest(dest);
  if (parsed !== null) return parsed;
  throw new WbError(`Invalid Wildberries geo dest: "${String(dest ?? "")}"`, {
    code: "BAD_REQUEST",
    hint: "Expected a non-zero integer such as -1257786 (Moscow) or a positive pickup-point dest ID.",
  });
}
