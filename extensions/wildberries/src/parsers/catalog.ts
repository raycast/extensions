import type { BasketRouter } from "../lib/baskets";
import { decodeHtmlEntities, kopecksToRub, omitEmpty, round2 } from "../lib/format";
import { buildProductImageUrl, buildProductUrl } from "../lib/urls";

export const DEFAULT_WALLET_DISCOUNT_PCT = 3;
export const WB_PUBLIC_STOCK_CAP = 46;
const MAX_COLORS = 4;
const MAX_INLINE_SIZES = 6;

export interface ParseSearchProductOptions {
  basketRouter?: BasketRouter;
  walletDiscountPct?: number;
}

export interface SearchProductItem {
  nm_id: number;
  imt_id?: number;
  name: string;
  brand?: string;
  brand_id?: number;
  supplier?: string;
  supplier_id?: number;
  supplier_rating?: number;
  rating?: number;
  feedbacks?: number;
  price?: number;
  old_price?: number;
  discount_pct?: number;
  wallet_price?: number;
  cashback?: number;
  return_fee?: number;
  in_stock: boolean;
  qty?: number;
  stock_capped?: boolean;
  delivery_hours?: number;
  colors?: string[];
  sizes?: string[];
  sizes_count?: number;
  pics_count?: number;
  feedback_points?: number;
  is_new?: boolean;
  url: string;
  image_url?: string;
}

export interface SearchMetadata {
  normquery?: string;
  title?: string;
  name?: string;
  total?: number;
}

export interface ParsedSearchResponse {
  products: SearchProductItem[];
  metadata?: SearchMetadata;
  total?: number;
}

export interface ClientSideFilterSpec {
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  inStockOnly?: boolean;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : null;
}

function cleanText(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const cleaned = decodeHtmlEntities(val).replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function toPositiveInt(val: unknown): number | undefined {
  if (typeof val === "boolean" || val === null || val === undefined) return undefined;
  const n = typeof val === "number" ? val : typeof val === "string" ? Number(val.trim()) : Number.NaN;
  if (!Number.isSafeInteger(n) || n <= 0) return undefined;
  return n;
}

function toNonNegInt(val: unknown): number | undefined {
  if (typeof val === "boolean" || val === null || val === undefined) return undefined;
  const n = typeof val === "number" ? val : typeof val === "string" ? Number(val.trim()) : Number.NaN;
  if (!Number.isSafeInteger(n) || n < 0) return undefined;
  return n;
}

function toFiniteNumber(val: unknown): number | undefined {
  if (typeof val === "boolean" || val === null || val === undefined) return undefined;
  const n =
    typeof val === "number"
      ? val
      : typeof val === "string" && val.trim() !== ""
        ? Number(val.trim().replace(",", "."))
        : Number.NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Exact WB Wallet price formula: `Math.floor(productPriceRub * (100 - walletDiscountPct) / 100)`. */
export function computeWalletPrice(
  productPriceRub: number | null | undefined,
  walletDiscountPct: number = DEFAULT_WALLET_DISCOUNT_PCT,
): number | null {
  if (typeof productPriceRub !== "number" || !Number.isFinite(productPriceRub) || productPriceRub <= 0) {
    return null;
  }
  const pct =
    typeof walletDiscountPct === "number" && Number.isFinite(walletDiscountPct)
      ? Math.max(0, Math.min(99, walletDiscountPct))
      : DEFAULT_WALLET_DISCOUNT_PCT;
  if (pct <= 0) return round2(productPriceRub);
  return Math.floor((productPriceRub * (100 - pct)) / 100);
}

export interface ExtractedSizePricing {
  price: number | null;
  old_price: number | null;
  discount_pct: number | null;
  wallet_price: number | null;
  cashback: number | null;
  return_fee: number | null;
  logistics: number | null;
}

function parseSinglePriceObj(
  priceObj: Record<string, unknown> | null,
  walletDiscountPct: number,
): ExtractedSizePricing | null {
  if (!priceObj) return null;

  const productRub = kopecksToRub(priceObj.product ?? priceObj.total);
  const basicRub = kopecksToRub(priceObj.basic);
  const effectivePrice = productRub ?? basicRub;
  if (effectivePrice === null) return null;

  const oldPrice = basicRub !== null && basicRub > effectivePrice ? basicRub : null;
  const discountPct =
    oldPrice !== null && oldPrice > 0 ? Math.round(((oldPrice - effectivePrice) / oldPrice) * 100) : null;

  const explicitWallet = kopecksToRub(priceObj.wallet);
  const walletPrice =
    explicitWallet !== null && explicitWallet < effectivePrice
      ? explicitWallet
      : computeWalletPrice(effectivePrice, walletDiscountPct);

  return {
    price: effectivePrice,
    old_price: oldPrice,
    discount_pct: discountPct && discountPct > 0 ? discountPct : null,
    wallet_price: walletPrice,
    cashback: kopecksToRub(priceObj.cashback),
    return_fee: kopecksToRub(priceObj.return),
    logistics: kopecksToRub(priceObj.logistics),
  };
}

function isRawSizeAvailable(sizeObj: Record<string, unknown>): boolean {
  if (Array.isArray(sizeObj.stocks)) {
    let sum = 0;
    for (const s of sizeObj.stocks) {
      const rec = asRecord(s);
      const q = toNonNegInt(rec?.qty);
      if (q !== undefined) sum += q;
    }
    return sum > 0;
  }
  if (toPositiveInt(sizeObj.wh) !== undefined) return true;
  const priceObj = asRecord(sizeObj.price);
  return kopecksToRub(priceObj?.product) !== null;
}

export function extractBestSizePricing(
  rawProduct: Record<string, unknown>,
  walletDiscountPct: number = DEFAULT_WALLET_DISCOUNT_PCT,
): ExtractedSizePricing {
  const sizes = Array.isArray(rawProduct.sizes) ? rawProduct.sizes : [];

  let bestAvailable: ExtractedSizePricing | null = null;
  let bestAny: ExtractedSizePricing | null = null;

  for (const item of sizes) {
    const sizeObj = asRecord(item);
    if (!sizeObj) continue;
    const pricing = parseSinglePriceObj(asRecord(sizeObj.price), walletDiscountPct);
    if (!pricing || pricing.price === null) continue;

    if (bestAny === null || (bestAny.price !== null && pricing.price < bestAny.price)) {
      bestAny = pricing;
    }
    if (isRawSizeAvailable(sizeObj)) {
      if (bestAvailable === null || (bestAvailable.price !== null && pricing.price < bestAvailable.price)) {
        bestAvailable = pricing;
      }
    }
  }

  return (
    bestAvailable ??
    bestAny ?? {
      price: null,
      old_price: null,
      discount_pct: null,
      wallet_price: null,
      cashback: null,
      return_fee: null,
      logistics: null,
    }
  );
}

function computeDeliveryHours(rawProduct: Record<string, unknown>): number | undefined {
  const t1 = toNonNegInt(rawProduct.time1);
  const t2 = toNonNegInt(rawProduct.time2);
  if (t1 !== undefined && t2 !== undefined) {
    const sum = t1 + t2;
    return sum > 0 ? sum : undefined;
  }
  if (t2 !== undefined && t2 > 0) return t2;
  if (t1 !== undefined && t1 > 0) return t1;

  const sizes = Array.isArray(rawProduct.sizes) ? rawProduct.sizes : [];
  let minHours: number | undefined;
  for (const sz of sizes) {
    const szObj = asRecord(sz);
    if (!szObj || !Array.isArray(szObj.stocks)) continue;
    for (const st of szObj.stocks) {
      const stObj = asRecord(st);
      if (!stObj) continue;
      const qty = toNonNegInt(stObj.qty) ?? 0;
      if (qty <= 0) continue;
      const total = (toNonNegInt(stObj.time1) ?? 0) + (toNonNegInt(stObj.time2) ?? 0);
      if (total > 0 && (minHours === undefined || total < minHours)) {
        minHours = total;
      }
    }
  }
  return minHours;
}

function extractColorNames(rawColors: unknown): string[] | undefined {
  if (!Array.isArray(rawColors) || rawColors.length === 0) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawColors) {
    const name = typeof item === "string" ? cleanText(item) : cleanText(asRecord(item)?.name);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= MAX_COLORS) break;
  }
  return out.length > 0 ? out : undefined;
}

function extractMeaningfulSizeNames(rawSizes: unknown): string[] {
  if (!Array.isArray(rawSizes)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawSizes) {
    const rec = asRecord(item);
    if (!rec) continue;
    const primary = cleanText(rec.name);
    const orig = cleanText(rec.origName);
    const label = primary && primary !== "0" ? primary : orig && orig !== "0" ? orig : undefined;
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push(label);
  }
  return out;
}

function computeTotalQuantity(rawProduct: Record<string, unknown>): { inStock: boolean; qty?: number } {
  const totalQty = toNonNegInt(rawProduct.totalQuantity);
  if (totalQty !== undefined) {
    return { inStock: totalQty > 0, qty: totalQty > 0 ? totalQty : undefined };
  }

  const sizes = Array.isArray(rawProduct.sizes) ? rawProduct.sizes : [];
  let hasStocksArray = false;
  let stockSum = 0;
  let hasWh = false;
  for (const item of sizes) {
    const rec = asRecord(item);
    if (!rec) continue;
    if (Array.isArray(rec.stocks)) {
      hasStocksArray = true;
      for (const st of rec.stocks) {
        const q = toNonNegInt(asRecord(st)?.qty);
        if (q !== undefined) stockSum += q;
      }
    }
    if (toPositiveInt(rec.wh) !== undefined) hasWh = true;
  }
  if (hasStocksArray) return { inStock: stockSum > 0, qty: stockSum > 0 ? stockSum : undefined };
  return { inStock: hasWh };
}

/** Detects Wildberries' nondeterministic decoy/honeypot `resultset=catalog` search responses. */
export function isDecoySearchResponse(raw: unknown): boolean {
  const root = asRecord(raw);
  if (!root) return false;
  const dataObj = asRecord(root.data);
  const rawProducts = Array.isArray(root.products)
    ? root.products
    : Array.isArray(dataObj?.products)
      ? (dataObj!.products as unknown[])
      : [];

  if (rawProducts.length === 0 || rawProducts.length > 2) return false;

  const meta = asRecord(root.metadata) ?? asRecord(dataObj?.metadata);
  const metaTitle = typeof meta?.title === "string" ? meta.title.trim() : "";

  const rawTotal = root.total ?? dataObj?.total ?? meta?.total;
  const totalNum =
    typeof rawTotal === "number" ? rawTotal : typeof rawTotal === "string" ? Number(rawTotal) : Number.NaN;
  const hasPositiveTotal = Number.isFinite(totalNum) && totalNum > 0;

  const hasAnyPrice = rawProducts.some((p) => {
    const rec = asRecord(p);
    if (!rec || !Array.isArray(rec.sizes)) return false;
    return rec.sizes.some((sz) => kopecksToRub(asRecord(asRecord(sz)?.price)?.product) !== null);
  });
  if (hasAnyPrice) return false;

  if (!hasPositiveTotal) return true;
  if (rawProducts.length === 1 && !metaTitle) return true;
  return false;
}

export function parseSearchProduct(raw: unknown, opts: ParseSearchProductOptions = {}): SearchProductItem | null {
  const obj = asRecord(raw);
  if (!obj) return null;

  const nmId = toPositiveInt(obj.id ?? obj.nmId ?? obj.nm_id);
  if (nmId === undefined) return null;

  const name = cleanText(obj.name) ?? `Product #${nmId}`;
  const imtId = toPositiveInt(obj.root ?? obj.imtId ?? obj.imt_id);
  const brand = cleanText(obj.brand);
  const brandId = toPositiveInt(obj.brandId ?? obj.brand_id);
  const supplier = cleanText(obj.supplier);
  const supplierId = toPositiveInt(obj.supplierId ?? obj.supplier_id);
  const rawSupRating = toFiniteNumber(obj.supplierRating ?? obj.supplier_rating);
  const supplierRating =
    rawSupRating !== undefined && rawSupRating > 0 ? (round2(rawSupRating) ?? undefined) : undefined;

  const rawReviewRating = toFiniteNumber(obj.reviewRating);
  const rawRating = toFiniteNumber(obj.rating);
  const rating =
    rawReviewRating !== undefined && rawReviewRating > 0
      ? (round2(rawReviewRating) ?? undefined)
      : rawRating !== undefined && rawRating > 0
        ? (round2(rawRating) ?? undefined)
        : undefined;

  const feedbacks = toPositiveInt(obj.feedbacks);
  const walletDiscountPct = opts.walletDiscountPct ?? DEFAULT_WALLET_DISCOUNT_PCT;
  const pricing = extractBestSizePricing(obj, walletDiscountPct);

  const { inStock: rawInStock, qty } = computeTotalQuantity(obj);
  const hasPositiveQty = qty !== undefined && qty > 0;
  const inStock = pricing.price === null && !hasPositiveQty ? false : rawInStock;
  const stockCapped = qty !== undefined && qty >= WB_PUBLIC_STOCK_CAP ? true : undefined;
  const deliveryHours = computeDeliveryHours(obj);
  const colors = extractColorNames(obj.colors);

  const meaningfulSizes = extractMeaningfulSizeNames(obj.sizes);
  const sizes = meaningfulSizes.length > 0 && meaningfulSizes.length <= MAX_INLINE_SIZES ? meaningfulSizes : undefined;
  const sizesCount = meaningfulSizes.length > MAX_INLINE_SIZES ? meaningfulSizes.length : undefined;

  const picsCount = toPositiveInt(obj.pics);
  const feedbackPoints = toPositiveInt(obj.feedbackPoints);
  const isNew = obj.isNew === true;

  let imageUrl: string | undefined;
  if (opts.basketRouter && (picsCount === undefined || picsCount > 0)) {
    try {
      const host = opts.basketRouter.resolveHost(nmId);
      imageUrl = buildProductImageUrl(host, nmId, 1, "c516x688");
    } catch {
      imageUrl = undefined;
    }
  }

  return omitEmpty<Record<string, unknown>>(
    {
      nm_id: nmId,
      imt_id: imtId,
      name,
      brand,
      brand_id: brandId,
      supplier,
      supplier_id: supplierId,
      supplier_rating: supplierRating,
      rating,
      feedbacks,
      price: pricing.price ?? undefined,
      old_price: pricing.old_price ?? undefined,
      discount_pct: pricing.discount_pct ?? undefined,
      wallet_price: pricing.wallet_price ?? undefined,
      cashback: pricing.cashback ?? undefined,
      return_fee: pricing.return_fee ?? undefined,
      in_stock: inStock,
      qty,
      stock_capped: stockCapped,
      delivery_hours: deliveryHours,
      colors,
      sizes,
      sizes_count: sizesCount,
      pics_count: picsCount,
      feedback_points: feedbackPoints,
      is_new: isNew ? true : undefined,
      url: buildProductUrl(nmId),
      image_url: imageUrl,
    },
    ["nm_id", "name", "in_stock", "url"],
  ) as unknown as SearchProductItem;
}

export function parseSearchResponse(raw: unknown, opts: ParseSearchProductOptions = {}): ParsedSearchResponse {
  const root = asRecord(raw);
  if (!root) return { products: [] };

  const dataObj = asRecord(root.data);
  const rawProducts = Array.isArray(root.products)
    ? root.products
    : Array.isArray(dataObj?.products)
      ? (dataObj!.products as unknown[])
      : [];

  const products: SearchProductItem[] = [];
  for (const item of rawProducts) {
    const parsed = parseSearchProduct(item, opts);
    if (parsed) products.push(parsed);
  }

  const total = toNonNegInt(root.total ?? dataObj?.total);
  const metaRec = asRecord(root.metadata ?? dataObj?.metadata);
  const metadata: SearchMetadata | undefined = metaRec
    ? (omitEmpty<Record<string, unknown>>({
        normquery: cleanText(metaRec.normquery),
        title: cleanText(metaRec.title),
        name: cleanText(metaRec.name),
        total: total ?? toNonNegInt(metaRec.total),
      }) as SearchMetadata)
    : undefined;

  return {
    products,
    ...(metadata && Object.keys(metadata).length > 0 ? { metadata } : {}),
    ...(total !== undefined ? { total } : metadata?.total !== undefined ? { total: metadata.total } : {}),
  };
}

export function applyClientSideFilters(
  items: readonly SearchProductItem[],
  filterSpec: ClientSideFilterSpec = {},
): SearchProductItem[] {
  const minPrice =
    typeof filterSpec.minPrice === "number" && Number.isFinite(filterSpec.minPrice) && filterSpec.minPrice > 0
      ? filterSpec.minPrice
      : undefined;
  const maxPrice =
    typeof filterSpec.maxPrice === "number" && Number.isFinite(filterSpec.maxPrice) && filterSpec.maxPrice > 0
      ? filterSpec.maxPrice
      : undefined;
  const minRating =
    typeof filterSpec.minRating === "number" && Number.isFinite(filterSpec.minRating) && filterSpec.minRating > 0
      ? filterSpec.minRating
      : undefined;
  const inStockOnly = Boolean(filterSpec.inStockOnly);

  if (minPrice === undefined && maxPrice === undefined && minRating === undefined && !inStockOnly) {
    return [...items];
  }

  return items.filter((item) => {
    if (inStockOnly && !item.in_stock) return false;
    const price = item.price;
    if (minPrice !== undefined && (price === undefined || price < minPrice)) return false;
    if (maxPrice !== undefined && (price === undefined || price > maxPrice)) return false;
    if (minRating !== undefined && (item.rating === undefined || item.rating < minRating)) return false;
    return true;
  });
}
