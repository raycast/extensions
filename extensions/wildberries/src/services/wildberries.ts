import type { WildberriesHttpClient } from "../api/client";
import { createAbortError, getPublicCache, setPublicCache, sleepWithAbort } from "../lib/async";
import { UPSTREAMS_URL } from "../lib/baskets";
import { WbError, redactSecrets } from "../lib/format";
import {
  REVIEWS_SUMMARY_URL,
  buildFeedbackPinUrl,
  buildFeedbackStaticUrl,
  buildFeedbackTagsUrl,
  buildPriceHistoryUrl,
  buildProductCardJsonUrl,
  buildProductSellersJsonUrl,
  buildQuestionsUrl,
  buildSupplierInfoUrl,
  buildSupplierLegalUrl,
  extractNmId,
  extractSellerId,
} from "../lib/urls";
import {
  type EnrichedCartResult,
  type EnrichedFavoritesResult,
  type ParsedActiveDeliveries,
  type ParsedBalance,
  type ParsedBonuses,
  type ParsedPersonalInfo,
  type ParsedPurchaseHistory,
  type ParsedUserAddresses,
  type ParsedUserGrade,
  buildEnrichedCart,
  buildEnrichedFavorites,
  parseActiveDeliveries,
  parseBalance,
  parseBonuses,
  parseCartSync,
  parseFavoritesSync,
  parsePersonalInfo,
  parsePurchaseHistory,
  parseUserAddresses,
  parseUserGrade,
} from "../parsers/account";
import {
  DEFAULT_WALLET_DISCOUNT_PCT,
  type SearchProductItem,
  applyClientSideFilters,
  isDecoySearchResponse,
  parseSearchResponse,
} from "../parsers/catalog";
import { type ParsedProductFull, parseProductFull } from "../parsers/product";
import {
  type ParsedQuestionsResult,
  type ParsedReviewsResult,
  parseQuestionsResponse,
  parseReviewsResponse,
} from "../parsers/reviews";
import { type SellerProfile, mergeSellerProfile, parseSellerLegal, parseSellerStats } from "../parsers/seller";
import type { SearchFilterState, WbHistoryStatusFilter, WbReviewSortMode, WbSearchSort } from "../types/wildberries";

const WB_INTERNAL_BASE = "https://www.wildberries.ru/__internal";
const WB_HIDE_VFLAGS = "4294967296";

const USER_GRADE_URL = "https://user-grade.wildberries.ru/api/v6/grade?curr=RUB&uf_loc=ru";
const BALANCE_FULL_URL = "https://wb-balance.wildberries.ru/wb-balance/api/v1/balance/full-balance";
const BONUSES_INFO_URL = "https://loyalty-balances.wildberries.ru/public/api/v1/bonuses/info";
const NOTICE_UNREAD_URL =
  "https://wbx-bell-v3.wildberries.ru/shard-proxy/api/v3/notice/unread?app_type=web&screen=main";
const PERSONAL_INFO_URL = "https://www.wildberries.ru/webapi/personalinfo";
const ADDRESSES_SYNC_URL = "https://user-data-syncer.wb.ru/addresses-syncer/api/v1/addresses/sync";
const CART_SYNC_URL = "https://www.wildberries.ru/__internal/cart-storage-api/api/basket/sync";
const FAVS_SYNC_URL = "https://user-data-syncer.wb.ru/favs-syncer/api/favs/syncwithfolders";
const OOFEX_ORDERS_URL = "https://wbxoofex.wildberries.ru/api/v2/orders";
const ORDO_ACTIVE_URL = "https://www.wildberries.ru/webapi/v2/lk/myorders/delivery/active";
const ASTRO_PURCHASES_URL = "https://astro.wildberries.ru/api/v1/shopper/api/v2/purchases/list";

const PUBLIC_SEARCH_TTL_MS = 3 * 60_000;
const PUBLIC_PRODUCT_TTL_MS = 5 * 60_000;
const PUBLIC_REVIEWS_TTL_MS = 5 * 60_000;
const PUBLIC_QUESTIONS_TTL_MS = 5 * 60_000;
const PUBLIC_SELLER_TTL_MS = 10 * 60_000;
const CARD_STATIC_TTL_MS = 30 * 60_000;
const USER_GRADE_TTL_MS = 30 * 60_000;

const STOP_RETRY_CODES: ReadonlySet<string> = new Set([
  "ANTIBOT_BLOCKED",
  "CAPTCHA_REQUIRED",
  "COOLDOWN_ACTIVE",
  "RATE_LIMITED",
  "AUTH_EXPIRED",
  "AUTH_REQUIRED",
]);

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : null;
}

function toPositiveInt(val: unknown): number | undefined {
  if (typeof val === "boolean" || val === null || val === undefined) return undefined;
  const n = typeof val === "number" ? val : typeof val === "string" ? Number(val.trim()) : Number.NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

function buildCardsDetailUrl(nmIds: readonly number[], dest: number): string {
  const qs = new URLSearchParams({
    appType: "1",
    curr: "rub",
    dest: String(dest),
    spp: "30",
    lang: "ru",
    hide_vflags: WB_HIDE_VFLAGS,
    ab_testing: "false",
    nm: nmIds.join(";"),
  });
  return `${WB_INTERNAL_BASE}/card/cards/v4/detail?${qs.toString()}`;
}

export async function resolveWalletDiscountPct(client: WildberriesHttpClient, signal?: AbortSignal): Promise<number> {
  const authed = await client.isAuthenticatedLocally(signal);
  if (!authed) return DEFAULT_WALLET_DISCOUNT_PCT;
  try {
    const raw = await client.getJson<Record<string, unknown>>(USER_GRADE_URL, {
      lane: "account",
      requireAuth: true,
      cacheTtlMs: USER_GRADE_TTL_MS,
      signal,
    });
    const grade = parseUserGrade(raw);
    const pct = grade.effective_wallet_discount_pct ?? grade.wallet_discount_pct;
    if (pct !== undefined && pct > 0 && pct <= 30) {
      return Math.round(pct);
    }
  } catch (err) {
    if (signal?.aborted) throw createAbortError(signal);
    void err;
  }
  return DEFAULT_WALLET_DISCOUNT_PCT;
}

// ---------------------------------------------------------------------------
// Catalog Search
// ---------------------------------------------------------------------------

export interface SearchCatalogResult {
  items: SearchProductItem[];
  total?: number;
  walletDiscountPct: number;
  dest: number;
  hasMore: boolean;
  nextCursor?: string;
  warnings: string[];
}

function buildSearchUrl(params: {
  query: string;
  sort: WbSearchSort;
  filters: SearchFilterState;
  dest: number;
  page: number;
}): string {
  const sp = new URLSearchParams({
    appType: "1",
    curr: "rub",
    dest: String(params.dest),
    lang: "ru",
    locale: "ru",
    page: String(params.page),
    sort: params.sort,
    spp: "30",
    ab_testing: "false",
    hide_vflags: WB_HIDE_VFLAGS,
    query: params.query,
    resultset: "catalog",
    inheritFilters: "false",
    suppressSpellcheck: "false",
  });

  const { priceMin, priceMax, highRating, originalOnly, minRating } = params.filters;
  if (
    (priceMin !== undefined && Number.isFinite(priceMin) && priceMin > 0) ||
    (priceMax !== undefined && Number.isFinite(priceMax) && priceMax > 0)
  ) {
    const minKopecks = priceMin && priceMin > 0 ? Math.floor(priceMin * 100) : 0;
    const maxKopecks = priceMax && priceMax > 0 ? Math.floor(priceMax * 100) : 1_000_000_000;
    sp.set("priceU", `${minKopecks};${maxKopecks}`);
  }
  if (highRating || (minRating !== undefined && minRating >= 4.7)) {
    sp.set("frating", "1");
  }
  if (originalOnly) {
    sp.set("foriginal", "1");
  }

  return `${WB_INTERNAL_BASE}/u-search/exactmatch/ru/common/v18/search?${sp.toString()}`;
}

export async function searchCatalog(
  client: WildberriesHttpClient,
  params: {
    query: string;
    sort: WbSearchSort;
    filters: SearchFilterState;
    cursor?: string;
    bypassPublicCache?: boolean;
  },
  signal?: AbortSignal,
): Promise<SearchCatalogResult> {
  await client.ensureSessionLoaded(signal);
  const query = params.query.trim();
  const dest = client.getEffectiveDest();
  const page = Math.max(1, Math.min(50, Number.parseInt(params.cursor || "1", 10) || 1));
  const walletDiscountPct = await resolveWalletDiscountPct(client, signal);
  if (signal?.aborted) throw createAbortError(signal);

  const cacheKey = `search:${dest}:w${walletDiscountPct}:${params.sort}:${JSON.stringify(params.filters)}:${page}:${query.toLowerCase()}`;
  if (!params.bypassPublicCache) {
    const cached = getPublicCache<SearchCatalogResult>(cacheKey);
    if (cached) return cached;
  }

  await client.ensureBasketUpstreams(signal).catch(() => false);
  if (signal?.aborted) throw createAbortError(signal);

  const uSearchUrl = buildSearchUrl({
    query,
    sort: params.sort,
    filters: params.filters,
    dest,
    page,
  });
  const fallbackSearchUrl = uSearchUrl.replace("/__internal/u-search/", "/__internal/search/");
  const attemptUrls = [uSearchUrl, uSearchUrl, fallbackSearchUrl];

  const warnings: string[] = [];
  let raw: unknown = undefined;
  let sawDecoy = false;
  let lastError: unknown = undefined;

  for (let i = 0; i < attemptUrls.length; i++) {
    if (signal?.aborted) throw createAbortError(signal);
    if (i > 0) {
      await sleepWithAbort(600, signal);
    }
    try {
      const candidate = await client.getJson<unknown>(attemptUrls[i], {
        lane: "search",
        cacheTtlMs: 0,
        signal,
      });
      if (!isDecoySearchResponse(candidate)) {
        raw = candidate;
        sawDecoy = false;
        break;
      }
      raw = candidate;
      sawDecoy = true;
    } catch (err) {
      if (signal?.aborted) throw createAbortError(signal);
      if (err instanceof WbError && err.code && STOP_RETRY_CODES.has(err.code)) {
        throw err;
      }
      lastError = err;
    }
  }

  if (raw === undefined) {
    throw lastError instanceof Error
      ? lastError
      : new WbError("Failed to fetch search results from Wildberries.", { code: "UPSTREAM_ERROR" });
  }

  if (sawDecoy) {
    warnings.push(
      "Wildberries returned a temporary decoy catalog response; try refreshing shortly or verifying your session cookies.",
    );
  }

  const parsed = parseSearchResponse(raw, {
    basketRouter: client.baskets,
    walletDiscountPct,
  });

  const filtered = applyClientSideFilters(parsed.products, {
    minPrice: params.filters.priceMin,
    maxPrice: params.filters.priceMax,
    minRating: params.filters.minRating ?? (params.filters.highRating ? 4.5 : undefined),
    inStockOnly: params.filters.inStockOnly,
  });

  const hasMore = !sawDecoy && parsed.products.length >= 60 && page < 50;
  const result: SearchCatalogResult = {
    items: filtered,
    ...(parsed.total !== undefined ? { total: parsed.total } : {}),
    walletDiscountPct,
    dest,
    hasMore,
    ...(hasMore ? { nextCursor: String(page + 1) } : {}),
    warnings,
  };

  if (!sawDecoy && filtered.length > 0) {
    setPublicCache(cacheKey, result, PUBLIC_SEARCH_TTL_MS);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Product Detail (Live cards/v4/detail + Public CDN card.json/price-history/seller)
// ---------------------------------------------------------------------------

async function fetchCardStatic(
  client: WildberriesHttpClient,
  nmId: number,
  signal?: AbortSignal,
): Promise<{ host: string; cardJson: Record<string, unknown> } | null> {
  await client.ensureBasketUpstreams(signal).catch(() => false);
  const candidates = client.baskets.getProbeCandidates(nmId, 2);

  for (const host of candidates) {
    if (signal?.aborted) throw createAbortError(signal);
    const url = buildProductCardJsonUrl(host, nmId, "ru");
    try {
      const res = await client.request<unknown>({
        url,
        method: "GET",
        lane: "cdn",
        requireAuth: false,
        requireWbaas: false,
        cacheTtlMs: CARD_STATIC_TTL_MS,
        allowHttpStatuses: [404],
        signal,
      });
      if (res.status === 200) {
        const cardObj = asRecord(res.data);
        if (cardObj) {
          client.baskets.rememberHost(nmId, host);
          return { host, cardJson: cardObj };
        }
      }
    } catch {
      if (signal?.aborted) throw createAbortError(signal);
    }
  }
  return null;
}

export interface ProductDetailData {
  product: ParsedProductFull;
  dest: number;
  warnings: string[];
}

export async function fetchProductDetail(
  client: WildberriesHttpClient,
  idOrUrl: number | string,
  opts: { bypassPublicCache?: boolean } = {},
  signal?: AbortSignal,
): Promise<ProductDetailData> {
  await client.ensureSessionLoaded(signal);
  const nmId = extractNmId(idOrUrl);
  const dest = client.getEffectiveDest();
  const hasWbaas = await client.hasUsableWbaas(signal);
  const walletDiscountPct = await resolveWalletDiscountPct(client, signal);
  if (signal?.aborted) throw createAbortError(signal);

  const cacheKey = `product:${dest}:${hasWbaas ? 1 : 0}:w${walletDiscountPct}:${nmId}`;
  if (!opts.bypassPublicCache) {
    const cached = getPublicCache<ProductDetailData>(cacheKey);
    if (cached) return cached;
  }

  const warnings: string[] = [];
  let detailError: unknown = null;

  const detailPromise = client
    .getJson<Record<string, unknown>>(buildCardsDetailUrl([nmId], dest), {
      lane: "api",
      cacheTtlMs: opts.bypassPublicCache ? 0 : 2 * 60_000,
      signal,
    })
    .catch((err) => {
      if (signal?.aborted) throw createAbortError(signal);
      detailError = err;
      return null;
    });

  const staticPromise = fetchCardStatic(client, nmId, signal);

  const [detailRaw, cardStatic] = await Promise.all([detailPromise, staticPromise]);
  if (signal?.aborted) throw createAbortError(signal);

  const detailProducts = Array.isArray(detailRaw?.products) ? detailRaw!.products : [];
  const matchedDetail =
    detailProducts.find((p) => toPositiveInt(asRecord(p)?.id) === nmId) ?? detailProducts[0] ?? null;
  const detailObj = asRecord(matchedDetail);
  const cardJson = cardStatic?.cardJson ?? null;

  if (!detailObj && !cardJson) {
    if (detailError instanceof WbError && detailError.code !== "NOT_FOUND") {
      throw detailError;
    }
    throw new WbError(`Wildberries product #${nmId} was not found.`, {
      code: "NOT_FOUND",
      hint: "Verify the article ID or wildberries.ru/catalog/<id>/detail.aspx URL.",
    });
  }

  if (!detailObj && detailError) {
    warnings.push(
      `Live pricing and stock unavailable: ${redactSecrets(detailError instanceof Error ? detailError.message : String(detailError))}`,
    );
  }

  const basketHost = cardStatic?.host ?? client.baskets.resolveHost(nmId);
  const sellingObj = asRecord(cardJson?.selling);
  const dataObj = asRecord(cardJson?.data);
  const supplierId = toPositiveInt(detailObj?.supplierId ?? sellingObj?.supplier_id);
  const subjectId = toPositiveInt(detailObj?.subjectId ?? dataObj?.subject_id);
  const brandId = toPositiveInt(detailObj?.brandId);

  const priceHistoryPromise = client
    .request<unknown>({
      url: buildPriceHistoryUrl(basketHost, nmId),
      method: "GET",
      lane: "cdn",
      requireAuth: false,
      requireWbaas: false,
      cacheTtlMs: CARD_STATIC_TTL_MS,
      allowHttpStatuses: [404],
      signal,
    })
    .then((res) => ({ data: res.status === 200 ? res.data : null, missing: res.status === 404 }))
    .catch(() => {
      if (signal?.aborted) throw createAbortError(signal);
      return { data: null, missing: true };
    });

  const sellerLegalPromise = (async (): Promise<unknown> => {
    try {
      const res = await client.request<unknown>({
        url: buildProductSellersJsonUrl(basketHost, nmId),
        method: "GET",
        lane: "cdn",
        requireAuth: false,
        requireWbaas: false,
        cacheTtlMs: CARD_STATIC_TTL_MS,
        allowHttpStatuses: [404],
        signal,
      });
      if (res.status === 200 && res.data) return res.data;
    } catch {
      if (signal?.aborted) throw createAbortError(signal);
    }
    if (supplierId !== undefined) {
      try {
        const res = await client.request<unknown>({
          url: buildSupplierLegalUrl(supplierId),
          method: "GET",
          lane: "cdn",
          requireAuth: false,
          requireWbaas: false,
          cacheTtlMs: CARD_STATIC_TTL_MS,
          allowHttpStatuses: [404],
          signal,
        });
        if (res.status === 200 && res.data) return res.data;
      } catch {
        if (signal?.aborted) throw createAbortError(signal);
      }
    }
    return null;
  })();

  const sellerStatsPromise =
    supplierId !== undefined
      ? client
          .getJson<unknown>(buildSupplierInfoUrl(supplierId, "RUB"), {
            lane: "api",
            requireAuth: false,
            requireWbaas: false,
            cacheTtlMs: CARD_STATIC_TTL_MS,
            signal,
          })
          .catch(() => {
            if (signal?.aborted) throw createAbortError(signal);
            return null;
          })
      : Promise.resolve(null);

  const breadcrumbsPromise =
    subjectId !== undefined && detailObj
      ? (() => {
          const qs = new URLSearchParams({ subject: String(subjectId), lang: "ru", locale: "ru" });
          if (brandId !== undefined) qs.set("brand", String(brandId));
          return client
            .getJson<unknown>(`${WB_INTERNAL_BASE}/site-path/for-product?${qs.toString()}`, {
              lane: "api",
              cacheTtlMs: 60 * 60_000,
              signal,
            })
            .catch(() => {
              if (signal?.aborted) throw createAbortError(signal);
              return null;
            });
        })()
      : Promise.resolve(null);

  const [priceHistoryRes, sellerLegalRaw, sellerStatsRaw, breadcrumbsRaw] = await Promise.all([
    priceHistoryPromise,
    sellerLegalPromise,
    sellerStatsPromise,
    breadcrumbsPromise,
  ]);
  if (signal?.aborted) throw createAbortError(signal);

  const parsed = parseProductFull({
    detail: detailObj ?? undefined,
    nmId,
    cardJson: cardJson ?? undefined,
    priceHistory: priceHistoryRes.data ?? undefined,
    priceHistoryMissing: priceHistoryRes.missing,
    sellerJson: sellerLegalRaw ?? undefined,
    sellerStats: sellerStatsRaw ?? undefined,
    breadcrumbs: breadcrumbsRaw ?? undefined,
    basketRouter: client.baskets,
    walletDiscountPct,
  });

  if (!parsed) {
    throw new WbError(`Failed to parse Wildberries product #${nmId}.`, { code: "PARSE_ERROR" });
  }

  const allWarnings = Array.from(new Set([...warnings, ...(parsed.warnings ?? [])]));
  const result: ProductDetailData = { product: parsed, dest, warnings: allWarnings };

  if (detailObj) {
    setPublicCache(cacheKey, result, PUBLIC_PRODUCT_TTL_MS);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Seller Profile (Public APIs + optional Seller Catalog)
// ---------------------------------------------------------------------------

export interface SellerProfileData {
  seller: SellerProfile;
  products: SearchProductItem[];
  totalProducts?: number;
  warnings: string[];
}

export async function fetchSellerProfile(
  client: WildberriesHttpClient,
  sellerIdInput: number | string,
  opts: { fallbackName?: string; fallbackRating?: number; includeProducts?: boolean; bypassPublicCache?: boolean } = {},
  signal?: AbortSignal,
): Promise<SellerProfileData> {
  await client.ensureSessionLoaded(signal);
  const sid = extractSellerId(sellerIdInput);
  const dest = client.getEffectiveDest();
  const includeProducts = opts.includeProducts !== false;
  const hasWbaas = await client.hasUsableWbaas(signal);
  const effectiveWallet = await resolveWalletDiscountPct(client, signal);
  if (signal?.aborted) throw createAbortError(signal);

  const cacheKey = `seller:${dest}:${includeProducts ? 1 : 0}:${hasWbaas ? 1 : 0}:w${effectiveWallet}:${sid}`;
  if (!opts.bypassPublicCache) {
    const cached = getPublicCache<SellerProfileData>(cacheKey);
    if (cached) return cached;
  }

  const warnings: string[] = [];
  const canFetchCatalog = includeProducts && hasWbaas;

  const catalogUrl = (() => {
    const sp = new URLSearchParams({
      appType: "1",
      curr: "rub",
      dest: String(dest),
      lang: "ru",
      locale: "ru",
      page: "1",
      sort: "popular",
      spp: "30",
      ab_testing: "false",
      hide_vflags: WB_HIDE_VFLAGS,
      supplier: String(sid),
    });
    return `${WB_INTERNAL_BASE}/catalog/sellers/v4/catalog?${sp.toString()}`;
  })();

  const [statsRes, legalRes, catalogRes] = await Promise.allSettled([
    client.getJson<unknown>(buildSupplierInfoUrl(sid, "RUB"), {
      lane: "api",
      requireAuth: false,
      requireWbaas: false,
      cacheTtlMs: opts.bypassPublicCache ? 0 : PUBLIC_SELLER_TTL_MS,
      allowHttpStatuses: [404],
      signal,
    }),
    client.getJson<unknown>(buildSupplierLegalUrl(sid), {
      lane: "cdn",
      requireAuth: false,
      requireWbaas: false,
      cacheTtlMs: opts.bypassPublicCache ? 0 : PUBLIC_SELLER_TTL_MS,
      allowHttpStatuses: [404],
      signal,
    }),
    canFetchCatalog
      ? client.getJson<unknown>(catalogUrl, {
          lane: "search",
          cacheTtlMs: opts.bypassPublicCache ? 0 : PUBLIC_SEARCH_TTL_MS,
          signal,
        })
      : Promise.resolve(null),
  ]);
  if (signal?.aborted) throw createAbortError(signal);

  const stats = statsRes.status === "fulfilled" ? parseSellerStats(statsRes.value) : null;
  if (statsRes.status === "rejected") {
    warnings.push(`Seller stats unavailable: ${redactSecrets(String(statsRes.reason))}`);
  }
  const legal = legalRes.status === "fulfilled" ? parseSellerLegal(legalRes.value) : null;
  if (legalRes.status === "rejected") {
    warnings.push(`Seller registration info unavailable: ${redactSecrets(String(legalRes.reason))}`);
  }

  let products: SearchProductItem[] = [];
  let totalProducts: number | undefined;
  if (catalogRes.status === "fulfilled" && catalogRes.value) {
    const parsed = parseSearchResponse(catalogRes.value, {
      basketRouter: client.baskets,
      walletDiscountPct: effectiveWallet,
    });
    products = parsed.products.slice(0, 20);
    totalProducts = parsed.total;
  } else if (catalogRes.status === "rejected") {
    warnings.push(
      `Seller catalog unavailable: ${redactSecrets(catalogRes.reason instanceof Error ? catalogRes.reason.message : String(catalogRes.reason))}`,
    );
  }

  const seller = mergeSellerProfile(stats, legal, {
    fallbackId: sid,
    fallbackName: opts.fallbackName ?? products[0]?.supplier,
    fallbackRating: opts.fallbackRating ?? products[0]?.supplier_rating,
  }) ?? { id: sid };

  const result: SellerProfileData = {
    seller,
    products,
    ...(totalProducts !== undefined ? { totalProducts } : {}),
    warnings,
  };
  setPublicCache(cacheKey, result, PUBLIC_SELLER_TTL_MS);
  return result;
}

// ---------------------------------------------------------------------------
// Reviews & Questions (Public CDN + Public Questions API — works without WBAAS)
// ---------------------------------------------------------------------------

async function resolveImtIdForProduct(
  client: WildberriesHttpClient,
  nmId: number,
  knownImtId?: number,
  signal?: AbortSignal,
): Promise<number> {
  if (knownImtId && Number.isSafeInteger(knownImtId) && knownImtId > 0) return knownImtId;

  const cachedImt = getPublicCache<number>(`nm2imt:${nmId}`);
  if (cachedImt) return cachedImt;

  const staticCard = await fetchCardStatic(client, nmId, signal);
  const fromStatic = toPositiveInt(staticCard?.cardJson?.imt_id ?? staticCard?.cardJson?.imtId);
  if (fromStatic !== undefined) {
    setPublicCache(`nm2imt:${nmId}`, fromStatic, CARD_STATIC_TTL_MS);
    return fromStatic;
  }

  if (await client.hasUsableWbaas(signal)) {
    const raw = await client.getJson<Record<string, unknown>>(buildCardsDetailUrl([nmId], client.getEffectiveDest()), {
      lane: "api",
      cacheTtlMs: 3 * 60_000,
      signal,
    });
    const list = Array.isArray(raw?.products) ? raw!.products : [];
    const prod = asRecord(list.find((p) => toPositiveInt(asRecord(p)?.id) === nmId) ?? list[0]);
    const fromDetail = toPositiveInt(prod?.root ?? prod?.imt_id ?? prod?.imtId);
    if (fromDetail !== undefined) {
      setPublicCache(`nm2imt:${nmId}`, fromDetail, CARD_STATIC_TTL_MS);
      return fromDetail;
    }
  }

  throw new WbError(`Could not resolve product card group (imtId) for article #${nmId}.`, {
    code: "NOT_FOUND",
  });
}

export async function fetchProductReviews(
  client: WildberriesHttpClient,
  params: {
    nmId: number;
    imtId?: number;
    sort: WbReviewSortMode;
    nmIdOnly?: boolean;
    offset?: number;
    limit?: number;
    bypassPublicCache?: boolean;
  },
  signal?: AbortSignal,
): Promise<ParsedReviewsResult> {
  await client.ensureSessionLoaded(signal);
  const imtId = await resolveImtIdForProduct(client, params.nmId, params.imtId, signal);
  const offset = Math.max(0, Math.trunc(params.offset ?? 0));
  const limit = Math.max(1, Math.min(50, Math.trunc(params.limit ?? 25)));

  const cacheKey = `reviews:${imtId}:${params.nmId}:${params.nmIdOnly ? 1 : 0}:${params.sort}:${offset}:${limit}`;
  if (!params.bypassPublicCache) {
    const cached = getPublicCache<ParsedReviewsResult>(cacheKey);
    if (cached) return cached;
  }

  const [revRes, tagsRes, summaryRes, pinRes] = await Promise.allSettled([
    client.request<unknown>({
      url: buildFeedbackStaticUrl(imtId),
      method: "GET",
      lane: "cdn",
      requireAuth: false,
      requireWbaas: false,
      cacheTtlMs: params.bypassPublicCache ? 0 : PUBLIC_REVIEWS_TTL_MS,
      allowHttpStatuses: [404],
      signal,
    }),
    client.request<unknown>({
      url: buildFeedbackTagsUrl(imtId),
      method: "GET",
      lane: "cdn",
      requireAuth: false,
      requireWbaas: false,
      cacheTtlMs: params.bypassPublicCache ? 0 : 10 * 60_000,
      allowHttpStatuses: [404],
      signal,
    }),
    offset === 0
      ? client.request<unknown>({
          url: REVIEWS_SUMMARY_URL,
          method: "POST",
          lane: "api",
          requireAuth: false,
          requireWbaas: false,
          body: { "imt-id": imtId },
          allowHttpStatuses: [204, 404],
          signal,
        })
      : Promise.resolve(null),
    offset === 0
      ? client.request<unknown>({
          url: buildFeedbackPinUrl(imtId),
          method: "GET",
          lane: "api",
          requireAuth: false,
          requireWbaas: false,
          cacheTtlMs: params.bypassPublicCache ? 0 : PUBLIC_REVIEWS_TTL_MS,
          allowHttpStatuses: [204, 404],
          signal,
        })
      : Promise.resolve(null),
  ]);
  if (signal?.aborted) throw createAbortError(signal);

  if (revRes.status === "rejected") {
    throw revRes.reason;
  }

  const rawReviews =
    revRes.value.status === 200 && revRes.value.data && typeof revRes.value.data === "object"
      ? revRes.value.data
      : { imtId, feedbackCount: 0, feedbacks: [] };
  const tagsRaw = tagsRes.status === "fulfilled" && tagsRes.value.status === 200 ? tagsRes.value.data : undefined;
  const summaryRaw =
    summaryRes.status === "fulfilled" && summaryRes.value && summaryRes.value.status === 200
      ? summaryRes.value.data
      : undefined;
  const pinnedRaw =
    pinRes.status === "fulfilled" && pinRes.value && pinRes.value.status === 200 ? pinRes.value.data : undefined;

  const parsed = parseReviewsResponse(rawReviews, {
    imtId,
    nmId: params.nmId,
    nmIdOnly: params.nmIdOnly,
    sort: params.sort,
    offset,
    limit,
    tagsRaw,
    summaryRaw,
    pinnedRaw,
  });

  setPublicCache(cacheKey, parsed, PUBLIC_REVIEWS_TTL_MS);
  return parsed;
}

export async function fetchProductQuestions(
  client: WildberriesHttpClient,
  params: { nmId: number; imtId?: number; skip?: number; take?: number; bypassPublicCache?: boolean },
  signal?: AbortSignal,
): Promise<ParsedQuestionsResult> {
  await client.ensureSessionLoaded(signal);
  const imtId = await resolveImtIdForProduct(client, params.nmId, params.imtId, signal);
  const skip = Math.max(0, Math.trunc(params.skip ?? 0));
  const take = Math.max(1, Math.min(30, Math.trunc(params.take ?? 30)));

  const cacheKey = `questions:${imtId}:${skip}:${take}`;
  if (!params.bypassPublicCache) {
    const cached = getPublicCache<ParsedQuestionsResult>(cacheKey);
    if (cached) return cached;
  }

  const raw = await client.getJson<unknown>(buildQuestionsUrl(imtId, take, skip), {
    lane: "api",
    requireAuth: false,
    requireWbaas: false,
    headers: { "X-Service-Name": "site" },
    cacheTtlMs: params.bypassPublicCache ? 0 : PUBLIC_QUESTIONS_TTL_MS,
    signal,
  });
  const parsed = parseQuestionsResponse(raw, { imtId, skip });
  setPublicCache(cacheKey, parsed, PUBLIC_QUESTIONS_TTL_MS);
  return parsed;
}

// ---------------------------------------------------------------------------
// Authenticated Personal Hub — STRICTLY READ-ONLY (NEVER written to plaintext Cache!)
// ---------------------------------------------------------------------------

async function postUdsReadSync(
  client: WildberriesHttpClient,
  opts: {
    baseUrl: string;
    label: string;
    body: Record<string, unknown> | unknown[];
    requireWbaas: boolean;
    signal?: AbortSignal;
  },
): Promise<{ raw: unknown; warnings: string[] }> {
  await client.ensureSessionLoaded(opts.signal);
  const deviceId = encodeURIComponent(client.getDeviceId());
  const makeUrl = (rememberMe: boolean) =>
    `${opts.baseUrl}?ts=0&device_id=${deviceId}${rememberMe ? "&remember_me=true" : ""}`;

  const raw = await client.postJson<unknown>(makeUrl(false), opts.body, {
    lane: "account",
    requireAuth: true,
    requireWbaas: opts.requireWbaas,
    headers: { "Wb-AppType": "site" },
    signal: opts.signal,
  });

  const state = asRecord(raw)?.state;
  if (Number(state) === 1) {
    const retryRaw = await client.postJson<unknown>(makeUrl(true), opts.body, {
      lane: "account",
      requireAuth: true,
      requireWbaas: opts.requireWbaas,
      headers: { "Wb-AppType": "site" },
      signal: opts.signal,
    });
    const retryState = asRecord(retryRaw)?.state;
    const warnings: string[] = [];
    if (retryState !== undefined && retryState !== null && Number(retryState) !== 0) {
      warnings.push(`${opts.label} returned sync state=${String(retryState)} (data may be partial).`);
    }
    return { raw: retryRaw, warnings };
  }

  const warnings: string[] = [];
  if (state !== undefined && state !== null && Number(state) !== 0) {
    warnings.push(`${opts.label} returned sync state=${String(state)} (data may be partial).`);
  }
  return { raw, warnings };
}

async function fetchDetailProductsMap(
  client: WildberriesHttpClient,
  nmIds: readonly number[],
  signal?: AbortSignal,
): Promise<Map<number, Record<string, unknown>>> {
  const map = new Map<number, Record<string, unknown>>();
  const unique = Array.from(new Set(nmIds.filter((id) => Number.isSafeInteger(id) && id > 0)));
  if (unique.length === 0) return map;

  const dest = client.getEffectiveDest();
  for (let i = 0; i < unique.length; i += 100) {
    if (signal?.aborted) throw createAbortError(signal);
    const chunk = unique.slice(i, i + 100);
    const raw = await client.getJson<unknown>(buildCardsDetailUrl(chunk, dest), {
      lane: "api",
      requireAuth: false,
      cacheTtlMs: 30_000,
      signal,
    });
    const root = asRecord(raw);
    const list = Array.isArray(root?.products) ? root!.products : [];
    for (const item of list) {
      const rec = asRecord(item);
      const id = toPositiveInt(rec?.id);
      if (id !== undefined && rec) map.set(id, rec);
    }
  }
  return map;
}

export interface WbAccountSummaryData {
  dest: number;
  unreadNotifications: number;
  grade?: ParsedUserGrade;
  balance?: ParsedBalance;
  bonuses?: ParsedBonuses;
  profile?: ParsedPersonalInfo;
  addresses?: ParsedUserAddresses;
  warnings: string[];
}

export async function fetchAccountSummary(
  client: WildberriesHttpClient,
  signal?: AbortSignal,
): Promise<WbAccountSummaryData> {
  await client.ensureSessionLoaded(signal);
  const canUseWbaas = await client.hasUsableWbaas(signal);

  const [gradeRes, balRes, bonRes, unreadRes, addrRes, profRes] = await Promise.allSettled([
    client.getJson<unknown>(USER_GRADE_URL, { lane: "account", requireAuth: true, signal }),
    client.getJson<unknown>(BALANCE_FULL_URL, {
      lane: "account",
      requireAuth: true,
      headers: { "site-locale": "ru" },
      signal,
    }),
    client.getJson<unknown>(BONUSES_INFO_URL, { lane: "account", requireAuth: true, signal }),
    client.getJson<unknown>(NOTICE_UNREAD_URL, { lane: "account", requireAuth: true, signal }),
    postUdsReadSync(client, {
      baseUrl: ADDRESSES_SYNC_URL,
      label: "Addresses sync",
      body: { addresses: [], sdp: [] },
      requireWbaas: false,
      signal,
    }),
    canUseWbaas
      ? client.postJson<unknown>(PERSONAL_INFO_URL, "", {
          lane: "account",
          requireAuth: true,
          requireWbaas: true,
          signal,
        })
      : Promise.resolve(undefined),
  ]);
  if (signal?.aborted) throw createAbortError(signal);

  const coreResults = [gradeRes, balRes, bonRes, unreadRes];
  const allRejectedAuth = coreResults.every(
    (r) =>
      r.status === "rejected" &&
      r.reason instanceof WbError &&
      (r.reason.code === "AUTH_EXPIRED" || r.reason.code === "AUTH_REQUIRED" || r.reason.code === "COOLDOWN_ACTIVE"),
  );
  if (allRejectedAuth && coreResults[0].status === "rejected") {
    throw coreResults[0].reason;
  }

  const warnings: string[] = [];
  const noteErr = (label: string, r: PromiseSettledResult<unknown>) => {
    if (r.status === "rejected") {
      warnings.push(`${label}: ${redactSecrets(r.reason instanceof Error ? r.reason.message : String(r.reason))}`);
    }
  };
  noteErr("Account grade", gradeRes);
  noteErr("WB Wallet balance", balRes);
  noteErr("Loyalty bonuses", bonRes);
  noteErr("Notifications", unreadRes);
  noteErr("Saved pickup points", addrRes);
  if (canUseWbaas) noteErr("Profile info", profRes);

  const grade = gradeRes.status === "fulfilled" ? parseUserGrade(gradeRes.value) : undefined;
  const balance = balRes.status === "fulfilled" ? parseBalance(balRes.value) : undefined;
  const bonuses = bonRes.status === "fulfilled" ? parseBonuses(bonRes.value) : undefined;
  const profile =
    profRes.status === "fulfilled" && profRes.value !== undefined ? parsePersonalInfo(profRes.value) : undefined;
  const addresses = addrRes.status === "fulfilled" ? parseUserAddresses(addrRes.value.raw) : undefined;
  if (addrRes.status === "fulfilled" && addrRes.value.warnings.length > 0) {
    warnings.push(...addrRes.value.warnings);
  }

  let unreadCount = 0;
  if (unreadRes.status === "fulfilled") {
    const uRec = asRecord(unreadRes.value);
    const dataRec = asRecord(uRec?.data) ?? uRec;
    const rawCount = Number(dataRec?.count ?? dataRec?.unread ?? dataRec?.unreadCount ?? 0);
    if (Number.isFinite(rawCount) && rawCount > 0) unreadCount = Math.trunc(rawCount);
  }

  return {
    dest: client.getEffectiveDest(),
    unreadNotifications: unreadCount,
    ...(grade ? { grade } : {}),
    ...(balance ? { balance } : {}),
    ...(bonuses ? { bonuses } : {}),
    ...(profile ? { profile } : {}),
    ...(addresses ? { addresses } : {}),
    warnings,
  };
}

export async function fetchActiveDeliveries(
  client: WildberriesHttpClient,
  signal?: AbortSignal,
): Promise<ParsedActiveDeliveries> {
  await client.ensureSessionLoaded(signal);
  await client.ensureBasketUpstreams(signal).catch(() => false);
  const canCallOrdo = await client.hasUsableWbaas(signal);
  const oofexUrl = `${OOFEX_ORDERS_URL}?limit=100&exclude_delivery_types=777,778&exclude_b2b=true&offset=0`;

  const [oofexRes, ordoRes] = await Promise.allSettled([
    client.getJson<unknown>(oofexUrl, { lane: "account", requireAuth: true, signal }),
    canCallOrdo
      ? client.postJson<unknown>(ORDO_ACTIVE_URL, "", {
          lane: "account",
          requireAuth: true,
          requireWbaas: true,
          headers: { "x-client-time": new Date().toISOString() },
          signal,
        })
      : Promise.resolve(undefined),
  ]);
  if (signal?.aborted) throw createAbortError(signal);

  if (oofexRes.status === "rejected" && (ordoRes.status === "rejected" || !canCallOrdo)) {
    throw oofexRes.reason;
  }

  const parsed = parseActiveDeliveries(
    oofexRes.status === "fulfilled" ? oofexRes.value : undefined,
    ordoRes.status === "fulfilled" ? ordoRes.value : undefined,
    client.baskets,
  );
  const extraWarnings: string[] = [];
  if (oofexRes.status === "rejected") {
    extraWarnings.push(
      `Primary deliveries feed failed: ${redactSecrets(oofexRes.reason instanceof Error ? oofexRes.reason.message : String(oofexRes.reason))}`,
    );
  }
  if (canCallOrdo && ordoRes.status === "rejected") {
    extraWarnings.push(
      `Secondary deliveries feed skipped: ${redactSecrets(ordoRes.reason instanceof Error ? ordoRes.reason.message : String(ordoRes.reason))}`,
    );
  }

  return {
    ...parsed,
    ...(extraWarnings.length > 0 || parsed.warnings?.length
      ? { warnings: [...extraWarnings, ...(parsed.warnings ?? [])] }
      : {}),
  };
}

export interface PurchaseHistoryPageResult extends ParsedPurchaseHistory {
  hasMore: boolean;
  nextCursor?: string;
}

export async function fetchPurchaseHistory(
  client: WildberriesHttpClient,
  params: { status?: WbHistoryStatusFilter; cursor?: string; limit?: number } = {},
  signal?: AbortSignal,
): Promise<PurchaseHistoryPageResult> {
  await client.ensureSessionLoaded(signal);
  await client.ensureBasketUpstreams(signal).catch(() => false);

  const offset = Math.max(0, Number.parseInt(params.cursor || "0", 10) || 0);
  const pageSize = Math.max(10, Math.min(100, Math.trunc(params.limit ?? 50)));
  const qs = new URLSearchParams({
    exclude_b2b: "true",
    limit: String(pageSize),
    offset: String(offset),
  });
  if (params.status === "purchased") {
    qs.set("status", "32");
  }

  const raw = await client.getJson<unknown>(`${ASTRO_PURCHASES_URL}?${qs.toString()}`, {
    lane: "account",
    requireAuth: true,
    requireWbaas: false,
    headers: { "wb-apptype": "site" },
    signal,
  });

  const parsed = parsePurchaseHistory(raw, client.baskets);
  const filtered =
    !params.status || params.status === "all"
      ? parsed.purchases
      : params.status === "purchased"
        ? parsed.purchases.filter((p) => p.status === "purchased")
        : params.status === "returned"
          ? parsed.purchases.filter((p) => p.status === "returned" || p.status === "defect_return")
          : parsed.purchases.filter((p) => p.status === "canceled" || p.status === "rejected");

  const hasMore = parsed.total_loaded >= pageSize;
  return {
    ...parsed,
    count: filtered.length,
    purchases: filtered,
    hasMore,
    ...(hasMore ? { nextCursor: String(offset + parsed.total_loaded) } : {}),
  };
}

export async function fetchCartReadOnly(
  client: WildberriesHttpClient,
  signal?: AbortSignal,
): Promise<EnrichedCartResult> {
  await client.ensureSessionLoaded(signal);
  await client.ensureBasketUpstreams(signal).catch(() => false);

  const syncRes = await postUdsReadSync(client, {
    baseUrl: CART_SYNC_URL,
    label: "Shopping cart sync",
    body: [],
    requireWbaas: true,
    signal,
  });
  const sync = parseCartSync(syncRes.raw);
  const walletPct = await resolveWalletDiscountPct(client, signal);

  if (sync.items.length === 0) {
    const empty = buildEnrichedCart(sync, new Map(), walletPct, client.baskets);
    return {
      ...empty,
      ...(syncRes.warnings.length > 0 ? { warnings: [...syncRes.warnings, ...(empty.warnings ?? [])] } : {}),
    };
  }

  const productsMap = await fetchDetailProductsMap(
    client,
    sync.items.map((it) => it.nm_id),
    signal,
  );
  const enriched = buildEnrichedCart(sync, productsMap, walletPct, client.baskets);
  return {
    ...enriched,
    ...(syncRes.warnings.length > 0 ? { warnings: [...syncRes.warnings, ...(enriched.warnings ?? [])] } : {}),
  };
}

export async function fetchFavoritesReadOnly(
  client: WildberriesHttpClient,
  signal?: AbortSignal,
): Promise<EnrichedFavoritesResult> {
  await client.ensureSessionLoaded(signal);
  await client.ensureBasketUpstreams(signal).catch(() => false);

  const syncRes = await postUdsReadSync(client, {
    baseUrl: FAVS_SYNC_URL,
    label: "Favorites sync",
    body: { items: [], folders: [], relations: [] },
    requireWbaas: false,
    signal,
  });
  const sync = parseFavoritesSync(syncRes.raw);
  const warnings = [...syncRes.warnings];

  let productsMap = new Map<number, Record<string, unknown>>();
  let walletPct = DEFAULT_WALLET_DISCOUNT_PCT;
  const visibleIds = sync.items.slice(0, 100).map((it) => it.nm_id);

  if (visibleIds.length > 0) {
    if (await client.hasUsableWbaas(signal)) {
      try {
        const [map, pct] = await Promise.all([
          fetchDetailProductsMap(client, visibleIds, signal),
          resolveWalletDiscountPct(client, signal),
        ]);
        productsMap = map;
        walletPct = pct;
      } catch (err) {
        if (signal?.aborted) throw createAbortError(signal);
        warnings.push(
          `Live price enrichment unavailable (${redactSecrets(err instanceof Error ? err.message : String(err))}); showing saved article IDs and folders.`,
        );
      }
    } else {
      warnings.push(
        "Cookie x_wbaas_token is missing or expired; showing saved favorite article IDs without live price enrichment.",
      );
    }
  }

  const enriched = buildEnrichedFavorites(sync, productsMap, walletPct, client.baskets);
  return {
    ...enriched,
    ...(warnings.length > 0 || enriched.warnings?.length
      ? { warnings: [...warnings, ...(enriched.warnings ?? [])] }
      : {}),
  };
}

export interface LiveSessionVerifyResult {
  authenticated: boolean;
  wbaasReachable: boolean;
  userName?: string;
  walletDiscountPct?: number;
  dest: number;
  message: string;
}

export async function verifyLiveSession(
  client: WildberriesHttpClient,
  signal?: AbortSignal,
): Promise<LiveSessionVerifyResult> {
  await client.ensureSessionLoaded(signal);
  const dest = client.getEffectiveDest();
  const locallyAuthed = await client.isAuthenticatedLocally(signal);
  const hasWbaas = await client.hasUsableWbaas(signal);

  let authenticated = false;
  let wbaasReachable = false;
  let userName: string | undefined;
  let walletDiscountPct: number | undefined;

  if (locallyAuthed) {
    const rawGrade = await client.getJson<unknown>(USER_GRADE_URL, {
      lane: "account",
      requireAuth: true,
      signal,
    });
    const grade = parseUserGrade(rawGrade);
    authenticated = true;
    walletDiscountPct = grade.effective_wallet_discount_pct ?? grade.wallet_discount_pct;

    if (hasWbaas) {
      try {
        const rawProf = await client.postJson<unknown>(PERSONAL_INFO_URL, "", {
          lane: "account",
          requireAuth: true,
          requireWbaas: true,
          signal,
        });
        const prof = parsePersonalInfo(rawProf);
        wbaasReachable = true;
        userName = prof.first_name;
      } catch {
        if (signal?.aborted) throw createAbortError(signal);
        wbaasReachable = false;
      }
    }
  } else if (hasWbaas) {
    // Guest WBAAS probe via lightweight upstreams/detail check
    await client.getJson<unknown>(buildCardsDetailUrl([146972802], dest), {
      lane: "api",
      requireAuth: false,
      requireWbaas: true,
      signal,
    });
    wbaasReachable = true;
  } else {
    // Uncached live CDN reachability check (fails loudly if offline or transport/proxy is broken)
    await client.getJson<unknown>(UPSTREAMS_URL, {
      lane: "cdn",
      requireAuth: false,
      requireWbaas: false,
      cacheTtlMs: 0,
      signal,
    });
  }

  await client.persistVerifiedAccountMeta({
    authenticated,
    wbaasReachable,
    ...(userName ? { userName } : {}),
    ...(walletDiscountPct !== undefined ? { walletDiscountPct } : {}),
    dest,
    verifiedAt: new Date().toISOString(),
  });

  const parts: string[] = [];
  if (authenticated) {
    parts.push(userName ? `Signed in as ${userName}` : "Signed in (Bearer JWT verified)");
    if (walletDiscountPct !== undefined) parts.push(`WB Wallet -${walletDiscountPct}%`);
    parts.push(wbaasReachable ? "WBAAS catalog ready" : "x_wbaas_token missing or expired");
  } else if (wbaasReachable) {
    parts.push("Guest catalog session verified (WBAAS ready)");
  } else {
    parts.push("Public CDN reachable; import browser cookies for search and My Wildberries");
  }

  return {
    authenticated,
    wbaasReachable,
    ...(userName ? { userName } : {}),
    ...(walletDiscountPct !== undefined ? { walletDiscountPct } : {}),
    dest,
    message: parts.join(" · "),
  };
}
