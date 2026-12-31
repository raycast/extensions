import { type ListEnvelope, type Listing, request, type Sale } from "./api";

export type SalesRange = "today" | "7d" | "30d";

const PAGE_SIZE = 100;
/** 2,000 sales: far past any reseller's 30 days, and a hard stop if the API ever ignored `page`. */
const MAX_PAGES = 20;
const MAX_TITLE_LOOKUPS = 40;

export function rangeStart(range: SalesRange, now = new Date()): Date {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (range === "7d") start.setDate(start.getDate() - 6);
  if (range === "30d") start.setDate(start.getDate() - 29);
  return start;
}

/**
 * Sales detected since `since`. GET /v1/sales pages newest first (by detectedAt) with no date filter, so this walks
 * pages until it passes `since`.
 */
export async function salesSince(since: Date): Promise<Sale[]> {
  const out: Sale[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await request<ListEnvelope<Sale>>("GET", "/sales", { query: { page, limit: PAGE_SIZE } });
    let passed = false;
    for (const sale of res.data) {
      if (new Date(sale.detectedAt) < since) {
        passed = true;
        break;
      }
      out.push(sale);
    }
    if (passed || res.data.length < PAGE_SIZE) break;
  }
  return out;
}

/** Listing titles for the sales' listings (GET /v1/listings/:id each, a few at a time). Missing ones are skipped. */
export async function listingTitles(sales: Sale[], max = MAX_TITLE_LOOKUPS): Promise<Record<string, string>> {
  const ids = [...new Set(sales.map((s) => s.listingId).filter((id): id is string => !!id))].slice(0, max);
  const titles: Record<string, string> = {};
  const batch = 8;
  for (let i = 0; i < ids.length; i += batch) {
    const results = await Promise.allSettled(
      ids.slice(i, i + batch).map((id) => request<Listing>("GET", `/listings/${id}`)),
    );
    for (const r of results) {
      if (r.status === "fulfilled") titles[r.value.id] = r.value.title || r.value.name || "";
    }
  }
  return titles;
}

export interface SalesData {
  sales: Sale[];
  titles: Record<string, string>;
}

export async function loadSales(range: SalesRange, titleLimit?: number): Promise<SalesData> {
  const sales = await salesSince(rangeStart(range));
  const titles = await listingTitles(sales, titleLimit);
  return { sales, titles };
}
