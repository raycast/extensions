import type { BasketRouter } from "../lib/baskets";
import {
  MAX_SANE_KOPECKS,
  decodeHtmlEntities,
  kopecksToRub,
  normalizeIsoDate,
  omitEmpty,
  round2,
  safePriceRub,
  withWarningsFirst,
} from "../lib/format";
import { buildProductImageUrl, buildProductUrl } from "../lib/urls";
import { DEFAULT_WALLET_DISCOUNT_PCT, computeWalletPrice, extractBestSizePricing } from "./catalog";

export interface ParsedPersonalInfo {
  warnings?: string[];
  is_authenticated: boolean;
  first_name?: string;
  phone?: string;
  email?: string;
  country?: string;
  purchase_percent?: number;
  purchase_amount_rub?: number;
  personal_discount_pct?: number;
}

export interface ParsedUserGrade {
  warnings?: string[];
  spp?: number;
  wallet_discount_pct?: number;
  wb_club_discount_pct?: number;
  effective_wallet_discount_pct?: number;
  is_wb_club?: boolean;
  purchase_percent?: number;
  order_count?: number;
  total_purchase_sum_rub?: number;
  postpaid_limit_rub?: number;
  remaining_postpaid_limit_rub?: number;
  wallet_status?: string;
  loyalty_title?: string;
}

export interface ParsedBalance {
  warnings?: string[];
  available_funds_rub?: number;
  wallet_balance_rub?: number;
  money_balance_rub?: number;
  bonus_balance_rub?: number;
  wallet_monthly_limit_rub?: number;
  wallet_monthly_limit_unlimited?: boolean;
  wallet_status?: string;
}

export interface ParsedBonuses {
  warnings?: string[];
  total_bonuses?: number;
  available_bonuses?: number;
  pending_bonuses?: number;
  burning_amount?: number;
  burning_date?: string;
}

export interface WbUserAddress {
  id: string;
  type: "pickpoint" | "courier" | "unknown";
  office_id?: number;
  dest?: number;
  address: string;
  city?: string;
  is_selected?: boolean;
  work_time?: string;
}

export interface ParsedUserAddresses {
  warnings?: string[];
  selected_address_id?: string;
  selected_office_id?: number;
  selected_dest?: number;
  count: number;
  addresses: WbUserAddress[];
}

export interface WbCartSyncItem {
  nm_id: number;
  chrt_id: number;
  quantity: number;
  added_at?: string;
  price_snapshot_rub?: number;
}

export interface ParsedCartSync {
  warnings?: string[];
  count: number;
  items: WbCartSyncItem[];
}

export interface WbEnrichedCartItem {
  nm_id: number;
  chrt_id: number;
  quantity: number;
  name?: string;
  brand?: string;
  size?: string;
  unit_price_rub?: number;
  old_price_rub?: number;
  wallet_unit_price_rub?: number;
  price_snapshot_rub?: number;
  line_total_rub?: number;
  wallet_line_total_rub?: number;
  in_stock: boolean;
  available_qty?: number;
  url: string;
  image_url?: string;
}

export interface EnrichedCartResult {
  warnings?: string[];
  wallet_discount_pct: number;
  total_items: number;
  total_quantity: number;
  live_priced_items: number;
  unpriced_items: number;
  total_rub: number | null;
  wallet_total_rub: number | null;
  items: WbEnrichedCartItem[];
}

export interface WbFavoriteSyncItem {
  nm_id: number;
  chrt_id?: number;
  added_at?: string;
  folder_ids?: string[];
}

export interface WbFavoriteFolder {
  id: string;
  name: string;
  items_count?: number;
}

export interface ParsedFavoritesSync {
  warnings?: string[];
  count: number;
  folders: WbFavoriteFolder[];
  items: WbFavoriteSyncItem[];
}

export interface WbEnrichedFavoriteItem {
  nm_id: number;
  name?: string;
  brand?: string;
  price_rub?: number;
  old_price_rub?: number;
  wallet_price_rub?: number;
  rating?: number;
  feedbacks?: number;
  in_stock?: boolean;
  folders?: string[];
  added_at?: string;
  url: string;
  image_url?: string;
}

export interface EnrichedFavoritesResult {
  warnings?: string[];
  wallet_discount_pct: number;
  total_items: number;
  count: number;
  folders: WbFavoriteFolder[];
  items: WbEnrichedFavoriteItem[];
}

export interface WbActiveDeliveryItem {
  rid?: string;
  order_id?: string;
  shk_id?: string;
  nm_id?: number;
  name?: string;
  brand?: string;
  supplier_name?: string;
  color?: string;
  size?: string;
  quantity?: number;
  price_rub?: number;
  total_price_rub?: number;
  status?: string;
  is_paid?: boolean;
  is_ready_for_pickup?: boolean;
  ordered_at?: string;
  estimated_delivery_at?: string;
  delivery_at?: string;
  expiry_at?: string;
  dst_office_id?: number;
  office_address?: string;
  has_pickup_code?: boolean;
  pickup_code?: string;
  image_url?: string;
}

export interface ParsedActiveDeliveries {
  warnings?: string[];
  total_count: number;
  ready_for_pickup_count: number;
  total_price_rub: number;
  deliveries: WbActiveDeliveryItem[];
}

export type WbPurchaseStatus =
  "purchased" | "returned" | "canceled" | "rejected" | "defect_return" | "in_transit" | "unknown";

export interface WbPurchaseItem {
  order_id?: string;
  rid?: string;
  shk_id?: string;
  nm_id?: number;
  brand?: string;
  name?: string;
  size?: string;
  color?: string;
  price_rub: number | null;
  status: WbPurchaseStatus;
  payment_type?: string;
  supplier_id?: number;
  created_at?: string;
  purchased_at?: string;
  image_url?: string;
}

export interface ParsedPurchaseHistory {
  warnings?: string[];
  total_loaded: number;
  count: number;
  purchased_count: number;
  returned_count: number;
  canceled_count: number;
  total_spent_rub: number;
  purchases: WbPurchaseItem[];
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : null;
}

function asArray(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

function flattenNestedArrays(val: unknown, depth = 0): unknown[] {
  if (!Array.isArray(val) || depth > 5) return [];
  const out: unknown[] = [];
  for (const item of val) {
    if (Array.isArray(item)) out.push(...flattenNestedArrays(item, depth + 1));
    else if (item !== null && item !== undefined) out.push(item);
  }
  return out;
}

function asInt(val: unknown): number | null {
  if (typeof val === "number") return Number.isSafeInteger(val) ? val : null;
  if (typeof val === "string" && /^-?\d{1,15}$/.test(val.trim())) {
    const n = Number.parseInt(val.trim(), 10);
    return Number.isSafeInteger(n) ? n : null;
  }
  return null;
}

function asPositiveInt(val: unknown): number | null {
  const n = asInt(val);
  return n !== null && n > 0 ? n : null;
}

function asNonNegInt(val: unknown): number | null {
  const n = asInt(val);
  return n !== null && n >= 0 ? n : null;
}

function asNumber(val: unknown): number | null {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "string" && val.trim() !== "") {
    const n = Number(val.trim().replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asBoolean(val: unknown): boolean | null {
  if (typeof val === "boolean") return val;
  if (val === 1 || val === "true") return true;
  if (val === 0 || val === "false") return false;
  return null;
}

function toSafeIdString(val: unknown): string | undefined {
  if (typeof val === "string") {
    const t = val.trim();
    return t ? t : undefined;
  }
  if (typeof val === "number" && Number.isFinite(val)) return String(Math.trunc(val));
  return undefined;
}

function cleanSingleLine(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const cleaned = decodeHtmlEntities(val).replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function isInt64Sentinel(val: unknown): boolean {
  const n = asNumber(val);
  return n !== null && Math.abs(n) > MAX_SANE_KOPECKS;
}

function parseSortableTs(raw: unknown): number {
  const iso = normalizeIsoDate(raw);
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) return "***";
  return `+${digits.slice(0, 1)}***${digits.slice(-4)}`;
}

function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 1) return "***";
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

function productThumb(nmId: number | undefined, basketRouter?: BasketRouter): string | undefined {
  if (!nmId || !basketRouter) return undefined;
  try {
    return buildProductImageUrl(basketRouter.resolveHost(nmId), nmId, 1, "c246x328");
  } catch {
    return undefined;
  }
}

export function parsePersonalInfo(raw: unknown): ParsedPersonalInfo {
  const root = asRecord(raw) ?? {};
  const warnings: string[] = [];
  const resultState = asInt(root.resultState);
  if (resultState !== null && resultState !== 0) {
    warnings.push(`Profile endpoint returned resultState=${resultState}.`);
  }

  const val = asRecord(root.value) ?? asRecord(root.data) ?? root;
  const userId = toSafeIdString(val.id ?? val.userId ?? val.user_id);
  const rawAuth = asBoolean(val.isAuthenticated ?? val.is_authenticated);
  const isAuthenticated = rawAuth !== null ? rawAuth : Boolean(userId);
  const firstName = cleanSingleLine(val.firstName ?? val.first_name);
  const phoneRaw =
    typeof val.phone === "number" && Number.isFinite(val.phone) && val.phone > 0
      ? `+${Math.trunc(val.phone)}`
      : cleanSingleLine(val.phone);
  const emailRaw = cleanSingleLine(val.email);

  const purchasePercent = asNumber(val.purchasePercent ?? val.purchase_percent);
  const purchaseAmountRub = safePriceRub(val.purchaseAmount ?? val.purchase_amount, { allowZero: true });
  const personalDiscount = asNumber(val.personalDiscount ?? val.personal_discount);

  return withWarningsFirst(
    omitEmpty<Record<string, unknown>>(
      {
        is_authenticated: isAuthenticated,
        first_name: firstName,
        phone: phoneRaw ? maskPhone(phoneRaw) : undefined,
        email: emailRaw ? maskEmail(emailRaw) : undefined,
        country: cleanSingleLine(val.country),
        purchase_percent: purchasePercent !== null ? (round2(purchasePercent) ?? undefined) : undefined,
        purchase_amount_rub: purchaseAmountRub ?? undefined,
        personal_discount_pct: personalDiscount !== null ? (round2(personalDiscount) ?? undefined) : undefined,
      },
      ["is_authenticated"],
    ) as unknown as ParsedPersonalInfo,
    warnings,
  );
}

export function parseUserGrade(raw: unknown): ParsedUserGrade {
  const root = asRecord(raw) ?? {};
  const warnings: string[] = [];
  const state = asInt(root.state);
  if (state !== null && state !== 0) {
    warnings.push(`User grade endpoint returned state=${state}.`);
  }
  const p = asRecord(root.payload) ?? asRecord(root.data) ?? root;
  const rawPayments = asArray(p.payments);
  let walletPaymentRec: Record<string, unknown> | null = null;
  let firstPaymentRec: Record<string, unknown> | null = null;

  for (const entry of rawPayments) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const wctypeId = asInt(rec.wctype_id ?? rec.wctypeId ?? rec.id);
    if (wctypeId === 1) walletPaymentRec = rec;
    if (!firstPaymentRec && asNumber(rec.discount_value ?? rec.discountValue) !== null) firstPaymentRec = rec;
  }

  const walletRec = asRecord(p.wallet);
  const chosen = walletPaymentRec ?? firstPaymentRec;
  const walletDiscountRaw = asNumber(
    chosen?.discount_value ?? chosen?.discountValue ?? walletRec?.discount_value ?? p.wallet_discount,
  );
  const walletDiscountPct =
    walletDiscountRaw !== null && walletDiscountRaw >= 0 && walletDiscountRaw <= 100
      ? (round2(walletDiscountRaw) ?? undefined)
      : undefined;

  const wbClubRaw = asNumber(
    chosen?.wb_club_full_discount ??
      chosen?.wbClubFullDiscount ??
      chosen?.wb_club_discount ??
      p.wb_club_full_discount ??
      p.wb_club_discount,
  );
  const wbClubDiscountPct =
    wbClubRaw !== null && wbClubRaw >= 0 && wbClubRaw <= 100 ? (round2(wbClubRaw) ?? undefined) : undefined;

  const clubObj = asRecord(p.wb_club) ?? asRecord(p.club);
  const isWbClub = asBoolean(p.is_wb_club ?? p.wb_club_active ?? clubObj?.is_active ?? clubObj?.active) ?? undefined;
  const effectiveWalletDiscountPct =
    isWbClub && wbClubDiscountPct !== undefined ? wbClubDiscountPct : walletDiscountPct;

  const loyalty = asRecord(p.loyalty_info) ?? asRecord(p.loyalty);
  const sppRaw = asNumber(p.spp);
  const purchasePctRaw = asNumber(p.purchase_percent);

  return withWarningsFirst(
    omitEmpty<Record<string, unknown>>({
      spp: sppRaw !== null ? (round2(sppRaw) ?? undefined) : undefined,
      wallet_discount_pct: walletDiscountPct,
      wb_club_discount_pct: wbClubDiscountPct,
      effective_wallet_discount_pct: effectiveWalletDiscountPct,
      is_wb_club: isWbClub,
      purchase_percent: purchasePctRaw !== null ? (round2(purchasePctRaw) ?? undefined) : undefined,
      order_count: asNonNegInt(p.order_count) ?? undefined,
      total_purchase_sum_rub: kopecksToRub(p.total_purchase_sum ?? p.purchase_sum, { allowZero: true }) ?? undefined,
      postpaid_limit_rub: kopecksToRub(p.postpaid_limit, { allowZero: true }) ?? undefined,
      remaining_postpaid_limit_rub: kopecksToRub(p.remaining_postpaid_limit, { allowZero: true }) ?? undefined,
      wallet_status: cleanSingleLine(walletRec?.wallet_status ?? p.wallet_status),
      loyalty_title: cleanSingleLine(loyalty?.title ?? loyalty?.name),
    }) as ParsedUserGrade,
    warnings,
  );
}

export function parseBalance(balanceRaw: unknown): ParsedBalance {
  const root = asRecord(balanceRaw) ?? {};
  const b = asRecord(root.data) ?? asRecord(root.payload) ?? root;

  const rawMonthlyLimit = b["wallet-monthly-limit"] ?? b.wallet_monthly_limit ?? b.walletMonthlyLimit;
  const monthlyLimitSentinel = isInt64Sentinel(rawMonthlyLimit);

  return omitEmpty<Record<string, unknown>>({
    available_funds_rub: kopecksToRub(b.available_funds_rub, { allowZero: true }) ?? undefined,
    wallet_balance_rub: kopecksToRub(b.wallet_balance_rub, { allowZero: true }) ?? undefined,
    money_balance_rub: kopecksToRub(b.money_balance_rub, { allowZero: true }) ?? undefined,
    bonus_balance_rub: kopecksToRub(b.bonus_balance, { allowZero: true }) ?? undefined,
    wallet_monthly_limit_rub: monthlyLimitSentinel
      ? undefined
      : (kopecksToRub(rawMonthlyLimit, { allowZero: true }) ?? undefined),
    wallet_monthly_limit_unlimited: monthlyLimitSentinel ? true : undefined,
    wallet_status: cleanSingleLine(b.wallet_status),
  }) as ParsedBalance;
}

export function parseBonuses(bonusesRaw: unknown): ParsedBonuses {
  const root = asRecord(bonusesRaw) ?? {};
  const d = asRecord(root.data) ?? asRecord(root.payload) ?? root;
  const safeBonusNum = (v: unknown): number | undefined => {
    if (isInt64Sentinel(v)) return undefined;
    const n = asNumber(v);
    return n !== null && n >= 0 ? (round2(n) ?? undefined) : undefined;
  };
  const burning = asRecord(d.burning ?? d.expiring);
  const burningAmt = safeBonusNum(burning?.amount ?? d.burning_amount);
  return omitEmpty<Record<string, unknown>>({
    total_bonuses: safeBonusNum(d.total_bonuses ?? d.totalBonuses ?? d.bonuses),
    available_bonuses: safeBonusNum(d.available_bonuses ?? d.availableBonuses),
    pending_bonuses: safeBonusNum(d.pending_bonuses ?? d.pendingBonuses),
    burning_amount: burningAmt && burningAmt > 0 ? burningAmt : undefined,
    burning_date: normalizeIsoDate(burning?.date ?? burning?.expire_at ?? d.burning_date) ?? undefined,
  }) as ParsedBonuses;
}

export function parseUserAddresses(raw: unknown): ParsedUserAddresses {
  const root = asRecord(raw) ?? {};
  const data = asRecord(root.data) ?? asRecord(root.payload) ?? asRecord(root.result_set) ?? root;
  const warnings: string[] = [];

  const state = asInt(root.state);
  if (state !== null && state !== 0) {
    warnings.push(`Addresses sync returned state=${state}.`);
  }

  const tagged: Array<{ raw: Record<string, unknown>; hintType: WbUserAddress["type"] }> = [];
  for (const item of flattenNestedArrays(data.sdp ?? root.sdp)) {
    const rec = asRecord(item);
    if (rec) tagged.push({ raw: rec, hintType: "pickpoint" });
  }
  for (const item of flattenNestedArrays(data.addresses ?? root.addresses)) {
    const rec = asRecord(item);
    if (rec) tagged.push({ raw: rec, hintType: "unknown" });
  }
  for (const item of flattenNestedArrays(data.result_set ?? root.result_set)) {
    const rec = asRecord(item);
    if (!rec) continue;
    const tbl = typeof rec.table === "string" ? rec.table.trim().toLowerCase() : "";
    tagged.push({ raw: rec, hintType: tbl === "sdp" ? "pickpoint" : "unknown" });
  }

  const byId = new Map<string, { entry: WbUserAddress; deleted: boolean; ts: number }>();
  for (let i = 0; i < tagged.length; i++) {
    const { raw: rec, hintType } = tagged[i];
    const id =
      toSafeIdString(rec.id ?? rec.address_id ?? rec.addressId ?? rec.office_id ?? rec.officeId) ?? `addr_${i}`;
    const isDeleted = asBoolean(rec.is_deleted ?? rec.isDeleted ?? rec.deleted) === true || asInt(rec.op_type) === 3;
    const tsNum = parseSortableTs(rec.ts ?? rec.updated_at ?? rec.client_ts);
    const existing = byId.get(id);
    if (existing && existing.ts > tsNum) continue;
    if (isDeleted) {
      byId.set(id, { entry: { id, type: hintType, address: "" }, deleted: true, ts: tsNum });
      continue;
    }

    const address = cleanSingleLine(rec.address ?? rec.full_address ?? rec.fullAddress ?? rec.name ?? rec.title) ?? "";
    const officeId =
      asPositiveInt(
        rec.office_id ??
          rec.officeId ??
          rec.pickup_point_id ??
          rec.pickupPointId ??
          rec.point_id ??
          (hintType === "pickpoint" ? rec.id : undefined),
      ) ?? undefined;

    let type: WbUserAddress["type"] = hintType;
    if (type === "unknown") {
      const rawType = cleanSingleLine(rec.type ?? rec.address_type ?? rec.addressType)?.toLowerCase();
      if (
        rawType === "self" ||
        rawType === "pickpoint" ||
        rawType === "pvz" ||
        rawType === "point" ||
        asInt(rec.type_point ?? rec.typePoint) === 1 ||
        officeId !== undefined
      ) {
        type = "pickpoint";
      } else if (
        rawType === "courier" ||
        rawType === "delivery" ||
        rawType === "home" ||
        asInt(rec.type_point ?? rec.typePoint) === 2
      ) {
        type = "courier";
      }
    }

    if (!address && officeId === undefined) continue;
    const dest = asInt(rec.dest ?? rec.dest_id);
    const isSelected = asBoolean(rec.is_selected ?? rec.selected ?? rec.is_default ?? rec.is_active) === true;

    byId.set(id, {
      entry: {
        id,
        type,
        ...(officeId !== undefined ? { office_id: officeId } : {}),
        ...(dest !== null && dest !== 0 ? { dest } : {}),
        address,
        ...(cleanSingleLine(rec.city ?? rec.city_name) ? { city: cleanSingleLine(rec.city ?? rec.city_name) } : {}),
        ...(isSelected ? { is_selected: true } : {}),
        ...(cleanSingleLine(rec.work_time ?? rec.workTime)
          ? { work_time: cleanSingleLine(rec.work_time ?? rec.workTime) }
          : {}),
      },
      deleted: false,
      ts: tsNum,
    });
  }

  const addresses = Array.from(byId.values())
    .filter((v) => !v.deleted)
    .map((v) => v.entry);
  const selected = addresses.find((a) => a.is_selected) ?? addresses[0];

  return withWarningsFirst(
    {
      ...(selected?.id ? { selected_address_id: selected.id } : {}),
      ...(selected?.office_id !== undefined ? { selected_office_id: selected.office_id } : {}),
      ...(selected?.dest !== undefined ? { selected_dest: selected.dest } : {}),
      count: addresses.length,
      addresses,
    },
    warnings,
  );
}

export function parseCartSync(raw: unknown): ParsedCartSync {
  const root = asRecord(raw) ?? {};
  const warnings: string[] = [];
  const state = asInt(root.state);
  if (state !== null && state !== 0) {
    warnings.push(`Cart sync returned state=${state}.`);
  }

  const rawResultSet = root.result_set ?? root.resultSet ?? root.items ?? root.data;
  const unwrapped = Array.isArray(rawResultSet)
    ? Array.isArray(rawResultSet[0])
      ? flattenNestedArrays(rawResultSet)
      : rawResultSet
    : [];

  const latestByKey = new Map<string, { item: WbCartSyncItem; deleted: boolean; ts: number }>();

  for (const entry of unwrapped) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const nmId = asPositiveInt(rec.cod_1s ?? rec.cod1S ?? rec.nm_id ?? rec.nmId);
    const chrtId = asPositiveInt(rec.chrt_id ?? rec.chrtId ?? rec.option_id ?? rec.optionId);
    if (nmId === null && chrtId === null) continue;

    const key = chrtId !== null ? `chrt:${chrtId}` : `nm:${nmId}`;
    const isDeleted = asBoolean(rec.is_deleted ?? rec.isDeleted ?? rec.deleted) === true || asInt(rec.op_type) === 3;
    const quantity = asInt(rec.quantity ?? rec.qty) ?? 0;
    const ts = Math.max(parseSortableTs(rec.ts), parseSortableTs(rec.client_ts ?? rec.add_ts));
    const existing = latestByKey.get(key);
    if (existing && existing.ts > ts) continue;

    if (isDeleted || quantity <= 0 || nmId === null) {
      latestByKey.set(key, { item: { nm_id: nmId ?? 0, chrt_id: chrtId ?? 0, quantity: 0 }, deleted: true, ts });
      continue;
    }

    let snapshotRub: number | undefined;
    if (typeof rec.meta_json === "string" && rec.meta_json.trim()) {
      try {
        const meta = asRecord(JSON.parse(rec.meta_json));
        snapshotRub =
          kopecksToRub(meta?.priceU ?? meta?.price_u ?? meta?.price_kopecks) ??
          safePriceRub(meta?.price_rub ?? meta?.priceRub) ??
          undefined;
      } catch {
        // ignore invalid meta_json
      }
    }

    latestByKey.set(key, {
      item: {
        nm_id: nmId,
        chrt_id: chrtId ?? 0,
        quantity,
        ...(normalizeIsoDate(rec.add_ts ?? rec.client_ts)
          ? { added_at: normalizeIsoDate(rec.add_ts ?? rec.client_ts)! }
          : {}),
        ...(snapshotRub !== undefined ? { price_snapshot_rub: snapshotRub } : {}),
      },
      deleted: false,
      ts,
    });
  }

  const items = Array.from(latestByKey.values())
    .filter((v) => !v.deleted)
    .map((v) => v.item);

  return withWarningsFirst({ count: items.length, items }, warnings);
}

export function buildEnrichedCart(
  sync: ParsedCartSync,
  productsMap: ReadonlyMap<number, Record<string, unknown>>,
  walletDiscountPct = DEFAULT_WALLET_DISCOUNT_PCT,
  basketRouter?: BasketRouter,
): EnrichedCartResult {
  const warnings = [...(sync.warnings ?? [])];
  const items: WbEnrichedCartItem[] = [];
  let totalQty = 0;
  let totalRub = 0;
  let walletTotalRub = 0;
  let livePricedItems = 0;
  let unpricedItems = 0;

  for (const row of sync.items) {
    const prod = productsMap.get(row.nm_id);
    const sizes = Array.isArray(prod?.sizes) ? prod!.sizes : [];
    const matchedSize =
      row.chrt_id > 0
        ? sizes.find((s) => {
            const rec = asRecord(s);
            return rec && asPositiveInt(rec.optionId ?? rec.chrtId ?? rec.chrt_id) === row.chrt_id;
          })
        : sizes.length === 1
          ? sizes[0]
          : undefined;
    const szRec = asRecord(matchedSize);
    const szPriceObj = asRecord(szRec?.price);
    // Only fall back to product-level bestPricing when the cart item has no specific chrt_id and at most one size
    const allowProductFallback = row.chrt_id === 0 && sizes.length <= 1;
    const bestPricing = allowProductFallback && prod ? extractBestSizePricing(prod, walletDiscountPct) : null;

    const unitPrice = kopecksToRub(szPriceObj?.product ?? szPriceObj?.total) ?? bestPricing?.price ?? undefined;
    const oldPrice = kopecksToRub(szPriceObj?.basic) ?? bestPricing?.old_price ?? undefined;
    const walletUnit =
      unitPrice !== undefined
        ? (kopecksToRub(szPriceObj?.wallet) ?? computeWalletPrice(unitPrice, walletDiscountPct) ?? unitPrice)
        : undefined;

    let availQty = 0;
    let inStock = false;
    if (szRec) {
      if (Array.isArray(szRec.stocks)) {
        for (const st of szRec.stocks) {
          availQty += asNonNegInt(asRecord(st)?.qty) ?? 0;
        }
        inStock = availQty > 0;
      } else if (asPositiveInt(szRec.wh) !== null) {
        inStock = true;
      } else if (allowProductFallback && prod) {
        availQty = asNonNegInt(prod.totalQuantity) ?? 0;
        inStock = availQty > 0;
      }
    } else if (allowProductFallback && prod) {
      availQty = asNonNegInt(prod.totalQuantity) ?? 0;
      inStock = availQty > 0;
    }

    const lineTotal = unitPrice !== undefined ? (round2(unitPrice * row.quantity) ?? undefined) : undefined;
    const walletLineTotal = walletUnit !== undefined ? (round2(walletUnit * row.quantity) ?? undefined) : undefined;
    totalQty += row.quantity;
    if (lineTotal !== undefined) {
      livePricedItems += 1;
      totalRub += lineTotal;
    } else {
      unpricedItems += 1;
    }
    if (walletLineTotal !== undefined) walletTotalRub += walletLineTotal;

    const rawSize = cleanSingleLine(szRec?.name ?? szRec?.origName);
    const size = rawSize && rawSize !== "0" ? rawSize : undefined;

    items.push({
      nm_id: row.nm_id,
      chrt_id: row.chrt_id,
      quantity: row.quantity,
      ...(cleanSingleLine(prod?.name) ? { name: cleanSingleLine(prod?.name) } : {}),
      ...(cleanSingleLine(prod?.brand) ? { brand: cleanSingleLine(prod?.brand) } : {}),
      ...(size ? { size } : {}),
      ...(unitPrice !== undefined ? { unit_price_rub: unitPrice } : {}),
      ...(oldPrice !== undefined && unitPrice !== undefined && oldPrice > unitPrice ? { old_price_rub: oldPrice } : {}),
      ...(walletUnit !== undefined ? { wallet_unit_price_rub: walletUnit } : {}),
      ...(unitPrice === undefined && row.price_snapshot_rub !== undefined
        ? { price_snapshot_rub: row.price_snapshot_rub }
        : {}),
      ...(lineTotal !== undefined ? { line_total_rub: lineTotal } : {}),
      ...(walletLineTotal !== undefined ? { wallet_line_total_rub: walletLineTotal } : {}),
      in_stock: inStock,
      ...(availQty > 0 ? { available_qty: availQty } : {}),
      url: buildProductUrl(row.nm_id),
      ...(productThumb(row.nm_id, basketRouter) ? { image_url: productThumb(row.nm_id, basketRouter) } : {}),
    });
  }

  const hasNoLivePrices = items.length > 0 && livePricedItems === 0;
  return withWarningsFirst(
    {
      wallet_discount_pct: walletDiscountPct,
      total_items: items.length,
      total_quantity: totalQty,
      live_priced_items: livePricedItems,
      unpriced_items: unpricedItems,
      total_rub: hasNoLivePrices ? null : (round2(totalRub) ?? 0),
      wallet_total_rub: hasNoLivePrices ? null : (round2(walletTotalRub) ?? 0),
      items,
    },
    warnings,
  );
}

export function parseFavoritesSync(raw: unknown): ParsedFavoritesSync {
  const root = asRecord(raw) ?? {};
  const data = asRecord(root.data) ?? asRecord(root.payload) ?? asRecord(root.result_set) ?? root;
  const warnings: string[] = [];

  const state = asInt(root.state);
  if (state !== null && state !== 0) {
    warnings.push(`Favorites sync returned state=${state}.`);
  }

  const rawItems: unknown[] = [...flattenNestedArrays(data.items ?? root.items)];
  const rawFolders: unknown[] = [...flattenNestedArrays(data.folders ?? root.folders)];
  const rawRelations: unknown[] = [...flattenNestedArrays(data.relations ?? root.relations)];

  const routeEntry = (entry: unknown, bucketIdx: number) => {
    const rec = asRecord(entry);
    const tbl = typeof rec?.table === "string" ? rec.table.trim().toLowerCase() : "";
    if (tbl === "items" || tbl === "item") rawItems.push(entry);
    else if (tbl === "folders" || tbl === "folder") rawFolders.push(entry);
    else if (tbl === "relations" || tbl === "relation") rawRelations.push(entry);
    else if (bucketIdx === 1) rawFolders.push(entry);
    else if (bucketIdx === 2) rawRelations.push(entry);
    else rawItems.push(entry);
  };

  const rs = Array.isArray(data.result_set) ? data.result_set : Array.isArray(root.result_set) ? root.result_set : null;
  if (rs) {
    if (rs.some((el) => Array.isArray(el))) {
      rs.forEach((bucket, idx) => {
        if (Array.isArray(bucket)) bucket.forEach((e) => routeEntry(e, idx));
        else if (bucket !== null && bucket !== undefined) routeEntry(bucket, idx);
      });
    } else {
      rs.forEach((e) => routeEntry(e, 0));
    }
  }

  const foldersById = new Map<string, { id: string; name: string; deleted: boolean; ts: number }>();
  for (const entry of rawFolders) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const id = toSafeIdString(rec.id ?? rec.folder_id ?? rec.folderId);
    if (!id) continue;
    const deleted = asBoolean(rec.is_deleted ?? rec.isDeleted ?? rec.deleted) === true || asInt(rec.op_type) === 3;
    const ts = Math.max(parseSortableTs(rec.ts ?? rec.updated_at), parseSortableTs(rec.client_ts ?? rec.created_at));
    const prev = foldersById.get(id);
    if (prev && prev.ts > ts) continue;
    foldersById.set(id, { id, name: cleanSingleLine(rec.name ?? rec.title) ?? `Folder ${id}`, deleted, ts });
  }

  const activeFolderIds = new Set<string>();
  for (const f of foldersById.values()) {
    if (!f.deleted) activeFolderIds.add(f.id);
  }

  const itemFolders = new Map<number, Set<string>>();
  for (const entry of rawRelations) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const folderId = toSafeIdString(rec.folder_id ?? rec.folderId);
    const nmId = asPositiveInt(rec.cod_1s ?? rec.cod1S ?? rec.nm_id ?? rec.nmId ?? rec.item_id);
    if (!folderId || nmId === null || !activeFolderIds.has(folderId)) continue;
    const deleted = asBoolean(rec.is_deleted ?? rec.isDeleted ?? rec.deleted) === true || asInt(rec.op_type) === 3;
    if (deleted) continue;
    const set = itemFolders.get(nmId) ?? new Set<string>();
    set.add(folderId);
    itemFolders.set(nmId, set);
  }

  const itemsByNm = new Map<number, { item: WbFavoriteSyncItem; deleted: boolean; ts: number }>();
  for (const entry of rawItems) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const nmId = asPositiveInt(rec.cod_1s ?? rec.cod1S ?? rec.nm_id ?? rec.nmId ?? rec.id);
    if (nmId === null) continue;
    const deleted = asBoolean(rec.is_deleted ?? rec.isDeleted ?? rec.deleted) === true || asInt(rec.op_type) === 3;
    const ts = Math.max(parseSortableTs(rec.ts ?? rec.updated_at), parseSortableTs(rec.client_ts ?? rec.add_ts));
    const prev = itemsByNm.get(nmId);
    if (prev && prev.ts > ts) continue;

    const fids = itemFolders.get(nmId);
    itemsByNm.set(nmId, {
      item: {
        nm_id: nmId,
        ...(asPositiveInt(rec.chrt_id ?? rec.chrtId) !== null
          ? { chrt_id: asPositiveInt(rec.chrt_id ?? rec.chrtId)! }
          : {}),
        ...(normalizeIsoDate(rec.client_ts ?? rec.add_ts ?? rec.ts)
          ? { added_at: normalizeIsoDate(rec.client_ts ?? rec.add_ts ?? rec.ts)! }
          : {}),
        ...(fids && fids.size > 0 ? { folder_ids: Array.from(fids) } : {}),
      },
      deleted,
      ts,
    });
  }

  const items = Array.from(itemsByNm.values())
    .filter((v) => !v.deleted)
    .sort((a, b) => b.ts - a.ts)
    .map((v) => v.item);

  const folders: WbFavoriteFolder[] = Array.from(foldersById.values())
    .filter((f) => !f.deleted)
    .map((f) => ({
      id: f.id,
      name: f.name,
      items_count: items.filter((it) => it.folder_ids?.includes(f.id)).length,
    }));

  return withWarningsFirst({ count: items.length, folders, items }, warnings);
}

export function buildEnrichedFavorites(
  sync: ParsedFavoritesSync,
  productsMap: ReadonlyMap<number, Record<string, unknown>>,
  walletDiscountPct = DEFAULT_WALLET_DISCOUNT_PCT,
  basketRouter?: BasketRouter,
): EnrichedFavoritesResult {
  const folderNameById = new Map(sync.folders.map((f) => [f.id, f.name]));
  const items: WbEnrichedFavoriteItem[] = sync.items.map((row) => {
    const prod = productsMap.get(row.nm_id);
    const pricing = prod ? extractBestSizePricing(prod, walletDiscountPct) : null;
    const rawRating = asNumber(prod?.reviewRating ?? prod?.rating);
    const rating = rawRating !== null && rawRating > 0 ? (round2(rawRating) ?? undefined) : undefined;
    const qty = asNonNegInt(prod?.totalQuantity);
    const inStock = prod ? (qty !== null ? qty > 0 : pricing?.price !== null) : undefined;
    const folders = row.folder_ids?.map((id) => folderNameById.get(id) ?? id).filter(Boolean);

    return {
      nm_id: row.nm_id,
      ...(cleanSingleLine(prod?.name) ? { name: cleanSingleLine(prod?.name) } : {}),
      ...(cleanSingleLine(prod?.brand) ? { brand: cleanSingleLine(prod?.brand) } : {}),
      ...(pricing?.price !== null && pricing?.price !== undefined ? { price_rub: pricing.price } : {}),
      ...(pricing?.old_price !== null && pricing?.old_price !== undefined ? { old_price_rub: pricing.old_price } : {}),
      ...(pricing?.wallet_price !== null && pricing?.wallet_price !== undefined
        ? { wallet_price_rub: pricing.wallet_price }
        : {}),
      ...(rating !== undefined ? { rating } : {}),
      ...(asPositiveInt(prod?.feedbacks) !== null ? { feedbacks: asPositiveInt(prod?.feedbacks)! } : {}),
      ...(inStock !== undefined ? { in_stock: inStock } : {}),
      ...(folders && folders.length > 0 ? { folders } : {}),
      ...(row.added_at ? { added_at: row.added_at } : {}),
      url: buildProductUrl(row.nm_id),
      ...(productThumb(row.nm_id, basketRouter) ? { image_url: productThumb(row.nm_id, basketRouter) } : {}),
    };
  });

  return withWarningsFirst(
    {
      wallet_discount_pct: walletDiscountPct,
      total_items: sync.items.length,
      count: items.length,
      folders: sync.folders,
      items,
    },
    sync.warnings,
  );
}

function detectReadyForPickup(status?: string, expiryAt?: string, pickupCode?: string): boolean {
  if (status) {
    const low = status.toLowerCase();
    if (
      low.includes("готов к выдач") ||
      low.includes("готов к получ") ||
      low.includes("прибыл") ||
      low.includes("доставлен в пвз") ||
      low.includes("ready")
    ) {
      return true;
    }
  }
  return Boolean(expiryAt && pickupCode);
}

function extractDeliveryRow(
  raw: Record<string, unknown>,
  source: "oofex" | "ordo",
  idx: number,
  basketRouter?: BasketRouter,
) {
  const rid = toSafeIdString(raw.uid ?? raw.rid ?? raw.rId ?? raw.srid);
  const orderId = toSafeIdString(raw.order_id ?? raw.orderId);
  const shkId = toSafeIdString(raw.shk_id ?? raw.shkId);
  const nmId = asPositiveInt(raw.nm_id ?? raw.nmId ?? raw.code1S ?? raw.cod_1s) ?? undefined;
  const chrtId = asPositiveInt(raw.chrt_id ?? raw.chrtId) ?? undefined;
  const dstOfficeId = asPositiveInt(raw.dst_office_id ?? raw.dstOfficeId ?? raw.office_id ?? raw.officeId) ?? undefined;

  const dedupKey = rid
    ? `rid:${rid.toLowerCase()}`
    : nmId !== undefined
      ? `fallback:${nmId}:${chrtId ?? 0}:${dstOfficeId ?? 0}:${idx}`
      : `idx:${source}:${idx}`;

  const rawSize = cleanSingleLine(raw.size ?? raw.techSize);
  const size = rawSize && rawSize !== "0" ? rawSize : undefined;

  const priceRub =
    raw.priceRub !== undefined
      ? (safePriceRub(raw.priceRub, { allowZero: true }) ?? undefined)
      : (kopecksToRub(raw.price, { allowZero: true }) ?? undefined);
  const totalPriceRub =
    raw.totalPriceRub !== undefined
      ? (safePriceRub(raw.totalPriceRub, { allowZero: true }) ?? undefined)
      : (kopecksToRub(raw.total_price ?? raw.totalPrice, { allowZero: true }) ?? undefined);

  const statusObj = asRecord(raw.trackingStatus ?? raw.status_info);
  const status = cleanSingleLine(
    raw.status_name ??
      raw.statusName ??
      statusObj?.name ??
      statusObj?.title ??
      (typeof raw.status === "string" ? raw.status : undefined) ??
      raw.tracking_status,
  );
  const isPaid =
    asBoolean(raw.is_paid ?? raw.isPaid) ?? (asBoolean(raw.postPay ?? raw.post_pay) === true ? false : undefined);
  const orderedAt = normalizeIsoDate(raw.order_dt ?? raw.orderDate ?? raw.created_at ?? raw.create_dt) ?? undefined;
  const estimatedDeliveryAt =
    normalizeIsoDate(raw.estimated_delivery_time ?? raw.estimatedDeliveryTime ?? raw.expected_delivery_dt) ?? undefined;
  const deliveryAt =
    normalizeIsoDate(raw.delivery_time ?? raw.deliveryTime ?? raw.delivery_date ?? raw.deliveryDate) ?? undefined;
  const expiryAt = normalizeIsoDate(raw.expiry_dt ?? raw.expiryDt ?? raw.expire_date ?? raw.expireDate) ?? undefined;
  const rawCode = toSafeIdString(raw.order_code ?? raw.orderCode ?? raw.pickup_code ?? raw.pickupCode ?? raw.code);
  const isReady = asBoolean(raw.is_ready ?? raw.ready_for_pickup) ?? detectReadyForPickup(status, expiryAt, rawCode);

  return {
    dedupKey,
    item: {
      rid,
      order_id: orderId,
      shk_id: shkId,
      nm_id: nmId,
      name: cleanSingleLine(raw.name ?? raw.goods_name ?? raw.goodsName),
      brand: cleanSingleLine(raw.brand ?? raw.brand_name ?? raw.brandName),
      supplier_name: cleanSingleLine(raw.supplier_name ?? raw.supplierName ?? raw.supplier),
      color: cleanSingleLine(raw.color),
      size,
      quantity: asPositiveInt(raw.quantity ?? raw.qty) ?? undefined,
      price_rub: priceRub,
      total_price_rub: totalPriceRub,
      status,
      is_paid: isPaid,
      is_ready_for_pickup: isReady ? true : undefined,
      ordered_at: orderedAt,
      estimated_delivery_at: estimatedDeliveryAt,
      delivery_at: deliveryAt,
      expiry_at: expiryAt,
      dst_office_id: dstOfficeId,
      office_address: cleanSingleLine(
        raw.full_address ?? raw.fullAddress ?? raw.office_address ?? raw.officeAddress ?? raw.address,
      ),
      has_pickup_code: rawCode ? true : undefined,
      pickup_code: rawCode,
      image_url: productThumb(nmId, basketRouter),
    } as WbActiveDeliveryItem,
  };
}

export function parseActiveDeliveries(
  oofexRaw: unknown,
  ordoRaw?: unknown,
  basketRouter?: BasketRouter,
): ParsedActiveDeliveries {
  const warnings: string[] = [];
  const merged = new Map<string, WbActiveDeliveryItem>();

  if (oofexRaw !== null && oofexRaw !== undefined) {
    const root = asRecord(oofexRaw);
    const list = Array.isArray(oofexRaw) ? oofexRaw : asArray(root?.data ?? root?.orders ?? root?.items);
    for (let i = 0; i < list.length; i++) {
      const rec = asRecord(list[i]);
      if (!rec) continue;
      const { dedupKey, item } = extractDeliveryRow(rec, "oofex", i, basketRouter);
      merged.set(dedupKey, item);
    }
  }

  if (ordoRaw !== null && ordoRaw !== undefined) {
    const root = asRecord(ordoRaw);
    const val = asRecord(root?.value) ?? root;
    const list = Array.isArray(ordoRaw) ? ordoRaw : asArray(val?.positions ?? val?.items ?? val?.orders);
    for (let i = 0; i < list.length; i++) {
      const rec = asRecord(list[i]);
      if (!rec) continue;
      const { dedupKey, item } = extractDeliveryRow(rec, "ordo", i, basketRouter);
      const existing = merged.get(dedupKey);
      if (!existing) {
        merged.set(dedupKey, item);
      } else {
        existing.name ??= item.name;
        existing.brand ??= item.brand;
        existing.supplier_name ??= item.supplier_name;
        existing.status ??= item.status;
        existing.price_rub ??= item.price_rub;
        existing.total_price_rub ??= item.total_price_rub;
        existing.ordered_at ??= item.ordered_at;
        existing.estimated_delivery_at ??= item.estimated_delivery_at;
        existing.delivery_at ??= item.delivery_at;
        existing.expiry_at ??= item.expiry_at;
        existing.office_address ??= item.office_address;
        existing.pickup_code ??= item.pickup_code;
        existing.has_pickup_code = existing.has_pickup_code || item.has_pickup_code;
        existing.is_ready_for_pickup = existing.is_ready_for_pickup || item.is_ready_for_pickup;
      }
    }
  }

  const deliveries = Array.from(merged.values());
  let readyCount = 0;
  let totalPriceRub = 0;
  for (const d of deliveries) {
    if (d.is_ready_for_pickup) readyCount++;
    const line = d.total_price_rub ?? d.price_rub;
    if (line !== undefined) totalPriceRub += line;
  }

  return withWarningsFirst(
    {
      total_count: deliveries.length,
      ready_for_pickup_count: readyCount,
      total_price_rub: round2(totalPriceRub) ?? 0,
      deliveries,
    },
    warnings,
  );
}

export function mapPurchaseStatus(
  status: number | null | undefined,
  statusId: number | null | undefined,
): WbPurchaseStatus {
  if (status === 32 || statusId === 16) return "purchased";
  if (status === 64 || statusId === 1) return "returned";
  if (status === 128 || statusId === 14) return "canceled";
  if (status === 256 || statusId === 2 || statusId === 15) return "rejected";
  if (status === 512 || statusId === 17) return "defect_return";
  if (status === 16 || statusId === 10) return "in_transit";
  return "unknown";
}

export function parsePurchaseHistory(astroRaw: unknown, basketRouter?: BasketRouter): ParsedPurchaseHistory {
  const root = asRecord(astroRaw) ?? {};
  const dataLevel1 = asRecord(root.data);
  const purchasesObj = asRecord(dataLevel1?.purchases ?? root.purchases);
  const purchasesData = asRecord(purchasesObj?.data);

  const rawItems = Array.isArray(astroRaw)
    ? astroRaw
    : asArray(
        purchasesData?.Items ??
          purchasesData?.items ??
          purchasesObj?.Items ??
          purchasesObj?.items ??
          dataLevel1?.Items ??
          dataLevel1?.items ??
          root.Items ??
          root.items ??
          asRecord(root.value)?.archive,
      );

  const purchases: WbPurchaseItem[] = [];
  let purchasedCount = 0;
  let returnedCount = 0;
  let canceledCount = 0;
  let totalSpentRub = 0;

  for (const entry of rawItems) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const rawStatus = asInt(rec.Status ?? rec.status);
    const rawStatusId = asInt(rec.StatusId ?? rec.status_id ?? rec.statusId);
    const status = mapPurchaseStatus(rawStatus, rawStatusId);
    const priceRub = kopecksToRub(rec.Price ?? rec.price, { allowZero: true });
    const nmId = asPositiveInt(rec.NmId ?? rec.nm_id ?? rec.nmId) ?? undefined;
    const rawSize = cleanSingleLine(rec.Size ?? rec.size);
    const size = rawSize && rawSize !== "0" ? rawSize : undefined;

    if (status === "purchased") {
      purchasedCount++;
      if (priceRub !== null) totalSpentRub += priceRub;
    } else if (status === "returned" || status === "defect_return") {
      returnedCount++;
    } else if (status === "canceled" || status === "rejected") {
      canceledCount++;
    }

    purchases.push({
      order_id: toSafeIdString(rec.OrderId ?? rec.order_id ?? rec.orderId),
      rid: toSafeIdString(rec.Rid ?? rec.rid ?? rec.rId ?? rec.uid),
      shk_id: toSafeIdString(rec.ShkId ?? rec.shk_id ?? rec.shkId),
      nm_id: nmId,
      brand: cleanSingleLine(rec.BrandName ?? rec.brand_name ?? rec.brand),
      name: cleanSingleLine(rec.GoodsName ?? rec.goods_name ?? rec.name),
      size,
      color: cleanSingleLine(rec.Color ?? rec.color),
      price_rub: priceRub,
      status,
      payment_type: cleanSingleLine(rec.PaymentType ?? rec.payment_type),
      supplier_id: asPositiveInt(rec.SupplierId ?? rec.supplier_id) ?? undefined,
      created_at: normalizeIsoDate(rec.CreateDt ?? rec.create_dt ?? rec.created_at) ?? undefined,
      purchased_at: normalizeIsoDate(rec.Dt ?? rec.dt ?? rec.purchased_at) ?? undefined,
      image_url: productThumb(nmId, basketRouter),
    });
  }

  return {
    total_loaded: rawItems.length,
    count: purchases.length,
    purchased_count: purchasedCount,
    returned_count: returnedCount,
    canceled_count: canceledCount,
    total_spent_rub: round2(totalSpentRub) ?? 0,
    purchases,
  };
}
