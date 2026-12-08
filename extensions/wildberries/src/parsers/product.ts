import type { BasketRouter } from "../lib/baskets";
import { decodeHtmlEntities, kopecksToRub, normalizeIsoDate, omitEmpty, round2 } from "../lib/format";
import { buildProductImageUrl, buildProductUrl } from "../lib/urls";
import {
  DEFAULT_WALLET_DISCOUNT_PCT,
  WB_PUBLIC_STOCK_CAP,
  computeWalletPrice,
  extractBestSizePricing,
} from "./catalog";
import { type SellerProfile, mergeSellerProfile, parseSellerLegal, parseSellerStats } from "./seller";

export type FulfillmentType = "FBO" | "FBS" | "mixed";

export interface ProductSizeItem {
  name: string;
  orig_name?: string;
  chrt_id?: number;
  price?: number;
  old_price?: number;
  wallet_price?: number;
  qty?: number;
  in_stock: boolean;
  delivery_hours?: number;
  fulfillment?: FulfillmentType;
}

export interface ProductSpecItem {
  group?: string;
  name: string;
  value: string;
}

export interface PriceHistoryPoint {
  date: string;
  price: number;
}

export interface ParsedPriceHistory {
  min_price: number;
  max_price: number;
  avg_price?: number;
  current_vs_min_pct?: number;
  last_updated?: string;
  points_count: number;
  points: PriceHistoryPoint[];
}

export interface ParseProductFullInput {
  detail?: unknown;
  nmId?: number;
  cardJson?: unknown;
  priceHistory?: unknown;
  priceHistoryMissing?: boolean;
  sellerJson?: unknown;
  sellerStats?: unknown;
  breadcrumbs?: unknown;
  basketRouter?: BasketRouter;
  walletDiscountPct?: number;
}

export interface ParsedProductFull {
  warnings?: string[];
  nm_id: number;
  imt_id?: number;
  url: string;
  name: string;
  brand?: string;
  brand_id?: number;
  vendor_code?: string;
  subject_id?: number;
  subject_name?: string;
  breadcrumbs?: string;
  price?: number;
  old_price?: number;
  discount_pct?: number;
  wallet_price?: number;
  wallet_discount_pct?: number;
  cashback?: number;
  return_fee?: number;
  rating?: number;
  feedbacks_count?: number;
  in_stock: boolean;
  has_live_detail: boolean;
  total_qty?: number;
  global_qty?: number;
  stock_capped?: boolean;
  delivery_hours?: number;
  fulfillment?: FulfillmentType;
  sizes?: ProductSizeItem[];
  sizes_count?: number;
  description?: string;
  specs?: ProductSpecItem[];
  compositions?: string[];
  contents?: string;
  colors?: string[];
  color_variants?: number[];
  has_video?: boolean;
  photos_count?: number;
  photos?: string[];
  price_history?: ParsedPriceHistory;
  price_history_note?: string;
  seller?: SellerProfile;
  weight_kg?: number;
  volume_l?: number;
  create_date?: string;
  update_date?: string;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : null;
}

function cleanText(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const cleaned = decodeHtmlEntities(val).replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function cleanMultilineText(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const decoded = decodeHtmlEntities(val);
  const cleaned = decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
    .join("\n")
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function toPositiveInt(val: unknown): number | undefined {
  if (typeof val === "boolean" || val === null || val === undefined) return undefined;
  const n = typeof val === "number" ? val : typeof val === "string" ? Number(val.trim()) : Number.NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

function toNonNegInt(val: unknown): number | undefined {
  if (typeof val === "boolean" || val === null || val === undefined) return undefined;
  const n = typeof val === "number" ? val : typeof val === "string" ? Number(val.trim()) : Number.NaN;
  return Number.isSafeInteger(n) && n >= 0 ? n : undefined;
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

function unwrapDetailProduct(rawDetail: unknown, targetNmId?: number): Record<string, unknown> | null {
  const root = asRecord(rawDetail);
  if (!root) return null;
  const dataObj = asRecord(root.data);
  const products = Array.isArray(root.products)
    ? root.products
    : Array.isArray(dataObj?.products)
      ? (dataObj!.products as unknown[])
      : null;

  if (products) {
    if (targetNmId !== undefined) {
      const matched = products.find((p) => toPositiveInt(asRecord(p)?.id) === targetNmId);
      if (matched) return asRecord(matched);
    }
    return asRecord(products[0]);
  }
  return toPositiveInt(root.id ?? root.nmId ?? root.nm_id) !== undefined ? root : null;
}

function classifyStockDtype(rawDtype: unknown): "FBO" | "FBS" | null {
  let bi: bigint | null = null;
  if (typeof rawDtype === "bigint") bi = rawDtype;
  else if (typeof rawDtype === "number" && Number.isFinite(rawDtype) && rawDtype >= 0)
    bi = BigInt(Math.trunc(rawDtype));
  else if (typeof rawDtype === "string" && /^\d+$/.test(rawDtype.trim())) {
    try {
      bi = BigInt(rawDtype.trim());
    } catch {
      bi = null;
    }
  }
  if (bi === null || bi === 0n) return null;
  const hasFbs = (bi & 7n) !== 0n;
  const hasFbo = (bi & 8n) !== 0n;
  if (hasFbo) return "FBO";
  if (hasFbs) return "FBS";
  return null;
}

function mergeFulfillment(hasFbo: boolean, hasFbs: boolean): FulfillmentType | undefined {
  if (hasFbo && hasFbs) return "mixed";
  if (hasFbo) return "FBO";
  if (hasFbs) return "FBS";
  return undefined;
}

function parseProductSizes(detail: Record<string, unknown> | null, walletDiscountPct: number) {
  const rawSizes = Array.isArray(detail?.sizes) ? detail!.sizes : [];
  const fallbackT1 = toNonNegInt(detail?.time1);
  const fallbackT2 = toNonNegInt(detail?.time2);
  const fallbackHours =
    fallbackT1 !== undefined || fallbackT2 !== undefined
      ? (fallbackT1 ?? 0) + (fallbackT2 ?? 0) || undefined
      : undefined;

  const sizes: ProductSizeItem[] = [];
  let totalQty = 0;
  let anyStockCapped = false;
  let globalMinHours: number | undefined;
  let globalHasFbo = false;
  let globalHasFbs = false;

  for (const item of rawSizes) {
    const sz = asRecord(item);
    if (!sz) continue;

    const chrtId = toPositiveInt(sz.optionId ?? sz.chrtId ?? sz.chrt_id);
    const primaryName = cleanText(sz.name);
    const origName = cleanText(sz.origName);
    const displayName =
      primaryName && primaryName !== "0" ? primaryName : origName && origName !== "0" ? origName : "One size";

    const priceObj = asRecord(sz.price);
    const priceRub = kopecksToRub(priceObj?.product ?? priceObj?.total) ?? kopecksToRub(priceObj?.basic);
    const basicRub = kopecksToRub(priceObj?.basic);
    const oldPriceRub = basicRub !== null && priceRub !== null && basicRub > priceRub ? basicRub : undefined;
    const explicitWallet = kopecksToRub(priceObj?.wallet);
    const walletRub =
      explicitWallet !== null && priceRub !== null && explicitWallet < priceRub
        ? explicitWallet
        : (computeWalletPrice(priceRub, walletDiscountPct) ?? undefined);

    const rawStocks = Array.isArray(sz.stocks) ? sz.stocks : [];
    let sizeQty = 0;
    let sizeMinHours: number | undefined;
    let sizeHasFbo = false;
    let sizeHasFbs = false;

    for (const stRaw of rawStocks) {
      const st = asRecord(stRaw);
      if (!st) continue;
      const q = toNonNegInt(st.qty) ?? 0;
      if (q <= 0) continue;
      sizeQty += q;
      if (q >= WB_PUBLIC_STOCK_CAP) anyStockCapped = true;

      const hours = (toNonNegInt(st.time1) ?? 0) + (toNonNegInt(st.time2) ?? 0);
      if (hours > 0 && (sizeMinHours === undefined || hours < sizeMinHours)) sizeMinHours = hours;

      const kind = classifyStockDtype(st.dtype);
      if (kind === "FBO") sizeHasFbo = true;
      else if (kind === "FBS") sizeHasFbs = true;
    }

    const inStock = rawStocks.length > 0 ? sizeQty > 0 : toPositiveInt(sz.wh) !== undefined;
    if (sizeQty > 0) totalQty += sizeQty;

    const effectiveHours = sizeMinHours ?? (inStock ? fallbackHours : undefined);
    if (effectiveHours !== undefined && (globalMinHours === undefined || effectiveHours < globalMinHours)) {
      globalMinHours = effectiveHours;
    }
    if (sizeHasFbo) globalHasFbo = true;
    if (sizeHasFbs) globalHasFbs = true;

    sizes.push(
      omitEmpty<Record<string, unknown>>(
        {
          name: displayName,
          orig_name: origName && origName !== "0" && origName !== displayName ? origName : undefined,
          chrt_id: chrtId,
          price: priceRub ?? undefined,
          old_price: oldPriceRub,
          wallet_price: walletRub,
          qty: sizeQty > 0 ? sizeQty : undefined,
          in_stock: inStock,
          delivery_hours: effectiveHours,
          fulfillment: mergeFulfillment(sizeHasFbo, sizeHasFbs),
        },
        ["name", "in_stock"],
      ) as unknown as ProductSizeItem,
    );
  }

  const topTotalQty = toNonNegInt(detail?.totalQuantity);
  if (totalQty === 0 && topTotalQty !== undefined && topTotalQty > 0) totalQty = topTotalQty;
  const globalQty = topTotalQty !== undefined && topTotalQty > totalQty ? topTotalQty : undefined;
  if (totalQty >= WB_PUBLIC_STOCK_CAP || (topTotalQty !== undefined && topTotalQty >= WB_PUBLIC_STOCK_CAP)) {
    anyStockCapped = true;
  }
  if (!globalHasFbo && !globalHasFbs && detail?.dtype !== undefined) {
    const topKind = classifyStockDtype(detail.dtype);
    if (topKind === "FBO") globalHasFbo = true;
    else if (topKind === "FBS") globalHasFbs = true;
  }

  return {
    sizes,
    totalQty,
    globalQty,
    anyStockCapped,
    minDeliveryHours: globalMinHours ?? fallbackHours,
    fulfillment: mergeFulfillment(globalHasFbo, globalHasFbs),
  };
}

function parseSpecifications(cardJson: Record<string, unknown> | null): ProductSpecItem[] {
  if (!cardJson) return [];
  const specs: ProductSpecItem[] = [];
  const seen = new Set<string>();

  const pushSpec = (nameRaw: unknown, valueRaw: unknown, groupRaw?: unknown) => {
    const name = cleanText(nameRaw);
    const value =
      typeof valueRaw === "string"
        ? cleanText(valueRaw)
        : typeof valueRaw === "number" || typeof valueRaw === "boolean"
          ? String(valueRaw)
          : undefined;
    if (!name || !value) return;
    const key = `${name.toLowerCase()}|${value.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    const group = cleanText(groupRaw);
    specs.push({ ...(group ? { group } : {}), name, value });
  };

  if (Array.isArray(cardJson.grouped_options)) {
    for (const grpRaw of cardJson.grouped_options) {
      const grp = asRecord(grpRaw);
      if (!grp || !Array.isArray(grp.options)) continue;
      const groupName = grp.group_name ?? grp.name;
      for (const optRaw of grp.options) {
        const opt = asRecord(optRaw);
        if (opt) pushSpec(opt.name, opt.value, groupName);
      }
    }
  }
  if (Array.isArray(cardJson.options)) {
    for (const optRaw of cardJson.options) {
      const opt = asRecord(optRaw);
      if (opt) pushSpec(opt.name, opt.value);
    }
  }

  return specs;
}

function parseCompositions(cardJson: Record<string, unknown> | null): string[] | undefined {
  if (!cardJson || !Array.isArray(cardJson.compositions)) return undefined;
  const out: string[] = [];
  for (const item of cardJson.compositions) {
    if (typeof item === "string") {
      const cleaned = cleanText(item);
      if (cleaned) out.push(cleaned);
      continue;
    }
    const obj = asRecord(item);
    if (!obj) continue;
    const name = cleanText(obj.name);
    const val = obj.value !== undefined && obj.value !== null ? String(obj.value).trim() : "";
    if (name && val) out.push(`${name}: ${val}`);
    else if (name) out.push(name);
  }
  return out.length > 0 ? out : undefined;
}

function parseBreadcrumbsString(breadcrumbsRaw: unknown, cardJson: Record<string, unknown> | null): string | undefined {
  const parts: string[] = [];
  const pushPart = (val: unknown) => {
    const text = cleanText(val);
    if (!text) return;
    if (text.toLowerCase() === "главная") return;
    if (parts.length > 0 && parts[parts.length - 1].toLowerCase() === text.toLowerCase()) return;
    parts.push(text);
  };

  if (Array.isArray(breadcrumbsRaw)) {
    for (const item of breadcrumbsRaw) {
      if (typeof item === "string") pushPart(item);
      else pushPart(asRecord(item)?.name ?? asRecord(item)?.title);
    }
  } else {
    const rec = asRecord(breadcrumbsRaw);
    const nestedList =
      (Array.isArray(rec?.sitePath) && rec!.sitePath) ||
      (Array.isArray(asRecord(rec?.value)?.sitePath) && (asRecord(rec?.value)!.sitePath as unknown[])) ||
      (Array.isArray(rec?.data) && rec!.data) ||
      (Array.isArray(rec?.breadcrumbs) && rec!.breadcrumbs) ||
      null;
    if (nestedList) {
      for (const item of nestedList) {
        if (typeof item === "string") pushPart(item);
        else pushPart(asRecord(item)?.name ?? asRecord(item)?.title);
      }
    }
  }

  if (parts.length === 0 && cardJson) {
    pushPart(cardJson.subj_root_name);
    pushPart(cardJson.subj_name);
  }
  return parts.length > 0 ? parts.join(" > ") : undefined;
}

export function parsePriceHistory(raw: unknown, currentPrice?: number | null): ParsedPriceHistory | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;

  const parsedPoints: Array<{ ts: number; date: string; price: number }> = [];
  for (const item of raw) {
    const rec = asRecord(item);
    if (!rec) continue;
    const priceObj = asRecord(rec.price);
    const priceRub = kopecksToRub(priceObj?.RUB ?? priceObj?.rub ?? rec.price);
    const iso = normalizeIsoDate(rec.dt);
    if (priceRub === null || !iso) continue;
    const ts = Date.parse(iso);
    if (Number.isNaN(ts)) continue;
    parsedPoints.push({ ts, date: iso.slice(0, 10), price: priceRub });
  }
  if (parsedPoints.length === 0) return null;

  parsedPoints.sort((a, b) => a.ts - b.ts);

  let minPrice = Number.POSITIVE_INFINITY;
  let maxPrice = Number.NEGATIVE_INFINITY;
  let sum = 0;
  for (const p of parsedPoints) {
    if (p.price < minPrice) minPrice = p.price;
    if (p.price > maxPrice) maxPrice = p.price;
    sum += p.price;
  }

  const avgPrice = round2(sum / parsedPoints.length) ?? undefined;
  const lastPoint = parsedPoints[parsedPoints.length - 1];
  const currentVsMinPct =
    typeof currentPrice === "number" && Number.isFinite(currentPrice) && minPrice > 0
      ? (round2(((currentPrice - minPrice) / minPrice) * 100) ?? undefined)
      : undefined;

  return {
    min_price: minPrice,
    max_price: maxPrice,
    ...(avgPrice !== undefined ? { avg_price: avgPrice } : {}),
    ...(currentVsMinPct !== undefined ? { current_vs_min_pct: currentVsMinPct } : {}),
    last_updated: lastPoint.date,
    points_count: parsedPoints.length,
    points: parsedPoints.slice(-12).map(({ date, price }) => ({ date, price })),
  };
}

export function buildProductPhotoUrls(
  nmId: number,
  photosCount: number,
  basketRouter: BasketRouter | undefined,
  opts?: { size?: "big" | "c516x688" | "c246x328"; limit?: number },
): string[] {
  if (!basketRouter || photosCount <= 0) return [];
  const size = opts?.size ?? "c516x688";
  const max = opts?.limit !== undefined ? Math.min(photosCount, Math.max(0, Math.floor(opts.limit))) : photosCount;
  if (max <= 0) return [];
  const host = basketRouter.resolveHost(nmId);
  const out: string[] = [];
  for (let i = 1; i <= max; i++) {
    out.push(buildProductImageUrl(host, nmId, i, size));
  }
  return out;
}

export function parseProductFull(input: ParseProductFullInput): ParsedProductFull | null {
  const detail = unwrapDetailProduct(input.detail, input.nmId);
  const cardJson = asRecord(input.cardJson);

  const nmId =
    toPositiveInt(input.nmId) ??
    toPositiveInt(detail?.id ?? detail?.nmId ?? detail?.nm_id) ??
    toPositiveInt(cardJson?.nm_id ?? cardJson?.nmId);
  if (nmId === undefined) return null;

  const warnings: string[] = [];
  const hasLiveDetail = Boolean(detail);
  if (!detail) {
    warnings.push(
      "Live price and stock data unavailable (requires Wildberries session cookies with x_wbaas_token); showing public CDN specifications and history.",
    );
  }

  const walletDiscountPct = input.walletDiscountPct ?? DEFAULT_WALLET_DISCOUNT_PCT;
  const imtId =
    toPositiveInt(detail?.root ?? detail?.imtId ?? detail?.imt_id) ??
    toPositiveInt(cardJson?.imt_id ?? cardJson?.imtId);

  const name = cleanText(detail?.name) ?? cleanText(cardJson?.imt_name) ?? `Product #${nmId}`;
  const sellingObj = asRecord(cardJson?.selling);
  const dataObj = asRecord(cardJson?.data);
  const mediaObj = asRecord(cardJson?.media);

  const brand = cleanText(detail?.brand) ?? cleanText(sellingObj?.brand_name);
  const brandId = toPositiveInt(detail?.brandId ?? detail?.brand_id);
  const vendorCode = cleanText(cardJson?.vendor_code);
  const subjectId = toPositiveInt(detail?.subjectId ?? dataObj?.subject_id);
  const subjectName = cleanText(cardJson?.subj_name ?? detail?.entity);
  const breadcrumbs = parseBreadcrumbsString(input.breadcrumbs, cardJson);

  const pricing = detail
    ? extractBestSizePricing(detail, walletDiscountPct)
    : {
        price: null,
        old_price: null,
        discount_pct: null,
        wallet_price: null,
        cashback: null,
        return_fee: null,
        logistics: null,
      };

  const sizeInfo = parseProductSizes(detail, walletDiscountPct);
  const inStock = sizeInfo.sizes.some((s) => s.in_stock) || sizeInfo.totalQty > 0;

  const rawReviewRating = toFiniteNumber(detail?.reviewRating);
  const rawRating = toFiniteNumber(detail?.rating);
  const rating =
    rawReviewRating !== undefined && rawReviewRating > 0
      ? (round2(rawReviewRating) ?? undefined)
      : rawRating !== undefined && rawRating > 0
        ? (round2(rawRating) ?? undefined)
        : undefined;
  const feedbacksCount = toPositiveInt(detail?.feedbacks);

  const description = cleanMultilineText(cardJson?.description);
  const specs = parseSpecifications(cardJson);
  const compositions = parseCompositions(cardJson);
  const contents = cleanText(cardJson?.contents);

  const colorSet = new Set<string>();
  const colors: string[] = [];
  const pushColor = (val: unknown) => {
    const c = cleanText(val);
    if (!c) return;
    const low = c.toLowerCase();
    if (colorSet.has(low)) return;
    colorSet.add(low);
    colors.push(c);
  };
  if (typeof cardJson?.nm_colors_names === "string") {
    for (const p of cardJson.nm_colors_names.split(",")) pushColor(p);
  }
  if (Array.isArray(detail?.colors)) {
    for (const c of detail!.colors) {
      if (typeof c === "string") pushColor(c);
      else pushColor(asRecord(c)?.name);
    }
  }

  const variantIds = new Set<number>();
  if (Array.isArray(cardJson?.full_colors)) {
    for (const e of cardJson!.full_colors) {
      const id = toPositiveInt(asRecord(e)?.nm_id ?? asRecord(e)?.nmId ?? e);
      if (id !== undefined) variantIds.add(id);
    }
  }
  if (Array.isArray(cardJson?.colors)) {
    for (const e of cardJson!.colors) {
      const id = toPositiveInt(e);
      if (id !== undefined) variantIds.add(id);
    }
  }
  const colorVariants = variantIds.size > 1 ? Array.from(variantIds) : undefined;

  const photosCount = toPositiveInt(mediaObj?.photo_count ?? detail?.pics);
  const hasVideo = mediaObj?.has_video === true;
  const photos = buildProductPhotoUrls(nmId, photosCount ?? 1, input.basketRouter, {
    size: "c516x688",
    limit: 6,
  });

  const parsedHistory = parsePriceHistory(input.priceHistory, pricing.price);
  const priceHistoryNote =
    !parsedHistory && (input.priceHistoryMissing || input.priceHistory === null)
      ? "Price history is unavailable for this item."
      : undefined;

  const parsedSellerStats = parseSellerStats(input.sellerStats);
  const parsedSellerLegal = parseSellerLegal(input.sellerJson);
  const seller = mergeSellerProfile(parsedSellerStats, parsedSellerLegal, {
    fallbackId: toPositiveInt(detail?.supplierId ?? sellingObj?.supplier_id),
    fallbackName: cleanText(detail?.supplier),
    fallbackRating: toFiniteNumber(detail?.supplierRating),
  });

  const weightKg = toFiniteNumber(detail?.weight);
  const volumeRawDl = toFiniteNumber(detail?.volume);
  const volumeL = volumeRawDl !== undefined && volumeRawDl > 0 ? (round2(volumeRawDl / 10) ?? undefined) : undefined;

  return omitEmpty<Record<string, unknown>>(
    {
      warnings: warnings.length > 0 ? warnings : undefined,
      nm_id: nmId,
      imt_id: imtId,
      url: buildProductUrl(nmId),
      name,
      brand,
      brand_id: brandId,
      vendor_code: vendorCode,
      subject_id: subjectId,
      subject_name: subjectName,
      breadcrumbs,
      price: pricing.price ?? undefined,
      old_price: pricing.old_price ?? undefined,
      discount_pct: pricing.discount_pct ?? undefined,
      wallet_price: pricing.wallet_price ?? undefined,
      wallet_discount_pct: pricing.wallet_price !== null ? walletDiscountPct : undefined,
      cashback: pricing.cashback ?? undefined,
      return_fee: pricing.return_fee ?? undefined,
      rating,
      feedbacks_count: feedbacksCount,
      in_stock: inStock,
      has_live_detail: hasLiveDetail,
      total_qty: sizeInfo.totalQty > 0 ? sizeInfo.totalQty : undefined,
      global_qty: sizeInfo.globalQty,
      stock_capped: sizeInfo.anyStockCapped ? true : undefined,
      delivery_hours: sizeInfo.minDeliveryHours,
      fulfillment: sizeInfo.fulfillment,
      sizes: sizeInfo.sizes.length > 0 ? sizeInfo.sizes : undefined,
      sizes_count: sizeInfo.sizes.length > 0 ? sizeInfo.sizes.length : undefined,
      description,
      specs: specs.length > 0 ? specs : undefined,
      compositions,
      contents,
      colors: colors.length > 0 ? colors : undefined,
      color_variants: colorVariants,
      has_video: hasVideo ? true : undefined,
      photos_count: photosCount,
      photos: photos.length > 0 ? photos : undefined,
      price_history: parsedHistory ?? undefined,
      price_history_note: priceHistoryNote,
      seller: seller ?? undefined,
      weight_kg: weightKg !== undefined && weightKg > 0 ? (round2(weightKg) ?? undefined) : undefined,
      volume_l: volumeL,
      create_date: normalizeIsoDate(cardJson?.create_date) ?? undefined,
      update_date: normalizeIsoDate(cardJson?.update_date) ?? undefined,
    },
    ["nm_id", "name", "url", "in_stock", "has_live_detail"],
  ) as unknown as ParsedProductFull;
}
