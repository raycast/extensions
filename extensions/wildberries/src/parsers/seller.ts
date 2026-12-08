import { decodeHtmlEntities, normalizeIsoDate, omitEmpty, round2 } from "../lib/format";
import { buildSellerUrl } from "../lib/urls";

export interface SellerStats {
  id: number;
  rating?: number;
  feedbacks_count?: number;
  sales_count?: number;
  registration_date?: string;
  delivery_duration_hours?: number;
  supp_ratio?: number;
  is_premium?: boolean;
  loyalty_level?: number;
  has_chestny_znak?: boolean;
  has_chat?: boolean;
  is_deleted?: boolean;
  deactivated?: boolean;
}

export interface SellerLegal {
  id?: number;
  name?: string;
  full_name?: string;
  trademark?: string;
  inn?: string;
  ogrn?: string;
  kpp?: string;
  legal_address?: string;
  country_code?: string;
}

export interface SellerProfile {
  id: number;
  name?: string;
  url?: string;
  rating?: number;
  feedbacks_count?: number;
  sales_count?: number;
  registration_date?: string;
  delivery_duration_hours?: number;
  supp_ratio?: number;
  is_premium?: boolean;
  loyalty_level?: number;
  has_chestny_znak?: boolean;
  has_chat?: boolean;
  is_deleted?: boolean;
  deactivated?: boolean;
  trademark?: string;
  legal_name?: string;
  inn?: string;
  ogrn?: string;
  kpp?: string;
  legal_address?: string;
  country_code?: string;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : null;
}

function cleanText(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const cleaned = decodeHtmlEntities(val).replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function cleanIdString(val: unknown): string | undefined {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) return String(Math.trunc(val));
  if (typeof val === "string") {
    const cleaned = val.trim();
    if (cleaned && cleaned !== "0") return cleaned;
  }
  return undefined;
}

function toPositiveInt(val: unknown): number | undefined {
  if (typeof val === "boolean" || val === null || val === undefined) return undefined;
  const n = typeof val === "number" ? val : typeof val === "string" ? Number(val.trim()) : Number.NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

function toNonNegNumber(val: unknown): number | undefined {
  if (typeof val === "boolean" || val === null || val === undefined) return undefined;
  const n = typeof val === "number" ? val : typeof val === "string" ? Number(val.trim().replace(",", ".")) : Number.NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function parseRatingValue(...candidates: unknown[]): number | undefined {
  for (const cand of candidates) {
    const num = toNonNegNumber(cand);
    if (num !== undefined && num > 0 && num <= 5) {
      return round2(num) ?? undefined;
    }
  }
  return undefined;
}

export function parseSellerStats(raw: unknown): SellerStats | null {
  const root = asRecord(raw);
  if (!root) return null;

  const obj = asRecord(root.data) ?? asRecord(root.supplier) ?? root;
  const id = toPositiveInt(obj.id ?? obj.supplierId ?? obj.supplier_id);
  if (id === undefined) return null;

  const rating = parseRatingValue(obj.valuationToHundredths, obj.valuation, obj.rating);
  const feedbacksCount = toPositiveInt(obj.feedbacksCount ?? obj.feedbacks_count);
  const salesCount = toPositiveInt(obj.saleItemQuantity ?? obj.sale_item_quantity);
  const registrationDate = normalizeIsoDate(obj.registrationDate ?? obj.registration_date) ?? undefined;
  const deliveryDuration = toPositiveInt(obj.deliveryDuration ?? obj.delivery_duration);
  const rawSuppRatio = toNonNegNumber(obj.suppRatio ?? obj.supp_ratio);
  const suppRatio = rawSuppRatio !== undefined && rawSuppRatio > 0 ? (round2(rawSuppRatio) ?? undefined) : undefined;
  const loyaltyLevel = toPositiveInt(obj.supplierLoyaltyProgramLevel ?? obj.loyaltyProgramLevel ?? obj.loyalty_level);

  return omitEmpty<Record<string, unknown>>(
    {
      id,
      rating,
      feedbacks_count: feedbacksCount,
      sales_count: salesCount,
      registration_date: registrationDate,
      delivery_duration_hours: deliveryDuration,
      supp_ratio: suppRatio,
      is_premium: obj.isPremium === true,
      loyalty_level: loyaltyLevel,
      has_chestny_znak: obj.hasChestnyZnakMarking === true,
      has_chat: obj.chatBetweenSellerAndClient === true,
      is_deleted: obj.isDeleted === true,
      deactivated: obj.deactivated === true,
    },
    ["id"],
  ) as unknown as SellerStats;
}

export function parseSellerLegal(raw: unknown): SellerLegal | null {
  const obj = asRecord(raw);
  if (!obj) return null;

  const id = toPositiveInt(obj.supplierId ?? obj.supplier_id ?? obj.id);
  const name = cleanText(obj.supplierName ?? obj.supplier_name ?? obj.name);
  const fullName = cleanText(obj.supplierFullName ?? obj.supplier_full_name ?? obj.fullName);
  const trademark = cleanText(obj.trademark ?? obj.tradeMark);
  const inn = cleanIdString(obj.inn ?? obj.taxpayerCode ?? obj.taxpayer_code);
  const ogrn = cleanIdString(obj.ogrn ?? obj.ogrnip ?? obj.ogrnIp);
  const kpp = cleanIdString(obj.kpp);
  const legalAddress = cleanText(obj.legalAddress ?? obj.legal_address);
  const countryCode = cleanText(obj.countryLocCode ?? obj.country_loc_code ?? obj.countryCode);

  if (id === undefined && !name && !fullName && !trademark && !inn && !ogrn && !legalAddress) {
    return null;
  }

  return omitEmpty<Record<string, unknown>>({
    id,
    name,
    full_name: fullName,
    trademark: trademark && trademark !== name ? trademark : undefined,
    inn,
    ogrn,
    kpp,
    legal_address: legalAddress,
    country_code: countryCode,
  }) as unknown as SellerLegal;
}

export function mergeSellerProfile(
  stats?: SellerStats | null,
  legal?: SellerLegal | null,
  opts?: { fallbackId?: number; fallbackName?: string; fallbackRating?: number },
): SellerProfile | null {
  const id = stats?.id ?? legal?.id ?? toPositiveInt(opts?.fallbackId);
  if (id === undefined) return null;

  const name = legal?.name ?? cleanText(opts?.fallbackName) ?? legal?.trademark ?? legal?.full_name;
  const rating = stats?.rating ?? parseRatingValue(opts?.fallbackRating);

  let url: string | undefined;
  try {
    url = buildSellerUrl(id);
  } catch {
    url = undefined;
  }

  const trademark = legal?.trademark && legal.trademark !== name ? legal.trademark : undefined;

  return omitEmpty<Record<string, unknown>>(
    {
      id,
      name,
      url,
      rating,
      feedbacks_count: stats?.feedbacks_count,
      sales_count: stats?.sales_count,
      registration_date: stats?.registration_date,
      delivery_duration_hours: stats?.delivery_duration_hours,
      supp_ratio: stats?.supp_ratio,
      is_premium: stats?.is_premium,
      loyalty_level: stats?.loyalty_level,
      has_chestny_znak: stats?.has_chestny_znak,
      has_chat: stats?.has_chat,
      is_deleted: stats?.is_deleted,
      deactivated: stats?.deactivated,
      trademark,
      legal_name: legal?.full_name,
      inn: legal?.inn,
      ogrn: legal?.ogrn,
      kpp: legal?.kpp,
      legal_address: legal?.legal_address,
      country_code: legal?.country_code,
    },
    ["id"],
  ) as unknown as SellerProfile;
}
