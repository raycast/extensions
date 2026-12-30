import { escapeSoqlString, getConnection, isSalesforceId } from "./sfdx";
import { getCurrentUserId } from "./widget-org";
import { withTimeout } from "./utils";
import { dayNumberFromIsoDate, localDayNumber } from "./my-day";

/**
 * My Deals: the signed-in user's open Opportunities closing by the end of this month (past due included).
 * Loading is read-only (apart from the user ID cache in widget-org.ts). The one write is
 * pushCloseDate, which runs only from a user action after a confirmation.
 */

// Widget runs must finish within 30 s: connect (<= 8 s), user ID (<= 6 s), then the deals, count and
// currency queries in parallel (<= 8 s each; a retry without CurrencyIsoCode adds at most 8 s more).
const CONNECT_TIMEOUT_MS = 8000;
const USER_ID_TIMEOUT_MS = 6000;
const QUERY_TIMEOUT_MS = 8000;

/** Deals closing within this many days from today get the "soon" icon. */
export const SOON_DAYS = 7;
/** How far "Push Close Date 1 Week" moves a deal. */
export const PUSH_DAYS = 7;

export interface Deal {
  id: string;
  name: string;
  amount?: number;
  /** Currency ISO code: the record's own in multi-currency orgs, else the org's default. */
  currency?: string;
  /** Close date as Salesforce returns it: YYYY-MM-DD, no time zone. */
  closeDate: string;
  stage?: string;
  probability?: number;
}

export interface MyDeals {
  deals: Deal[];
  /** Total matching deals, or undefined if the count query failed. */
  total?: number;
  /** True when more deals match than `deals` holds. */
  hasMore: boolean;
}

function soqlId(id: string): string {
  if (!isSalesforceId(id)) throw new Error(`Invalid Salesforce ID: ${id}`);
  return `'${escapeSoqlString(id)}'`;
}

function dealsWhere(userId: string): string {
  // THIS_MONTH as an upper bound means "on or before the last day of this month", so past-due deals count.
  return `WHERE OwnerId = ${soqlId(userId)} AND IsClosed = false AND CloseDate <= THIS_MONTH`;
}

/** Most overdue first, then soonest; Id breaks ties so the order is stable between runs. */
export function buildDealsQuery(userId: string, limit: number, withCurrency = true): string {
  const fields = ["Id", "Name", "Amount", "CloseDate", "StageName", "Probability"];
  if (withCurrency) fields.push("CurrencyIsoCode");
  return (
    `SELECT ${fields.join(", ")} FROM Opportunity ${dealsWhere(userId)} ` +
    `ORDER BY CloseDate ASC, Id ASC LIMIT ${Math.max(1, Math.floor(limit))}`
  );
}

export function buildDealsCountQuery(userId: string): string {
  return `SELECT COUNT() FROM Opportunity ${dealsWhere(userId)}`;
}

interface OpportunityRecord {
  Id: string;
  Name?: string | null;
  Amount?: number | null;
  CloseDate: string;
  StageName?: string | null;
  Probability?: number | null;
  CurrencyIsoCode?: string | null;
}

export function toDeal(r: OpportunityRecord, defaultCurrency?: string): Deal {
  return {
    id: r.Id,
    name: r.Name?.trim() || "(No name)",
    amount: typeof r.Amount === "number" && Number.isFinite(r.Amount) ? r.Amount : undefined,
    currency: r.CurrencyIsoCode || defaultCurrency || undefined,
    closeDate: r.CloseDate,
    stage: r.StageName || undefined,
    probability: typeof r.Probability === "number" ? r.Probability : undefined,
  };
}

/** Past due first (most overdue first), then soonest close date, then name. */
export function sortDeals(deals: Deal[]): Deal[] {
  return [...deals].sort((a, b) => a.closeDate.localeCompare(b.closeDate) || a.name.localeCompare(b.name));
}

/** True when a query failed because the field doesn't exist (CurrencyIsoCode in single-currency orgs). */
function isMissingCurrencyField(error: unknown): boolean {
  const code = String((error as { errorCode?: unknown } | undefined)?.errorCode ?? "");
  const message = error instanceof Error ? error.message : String(error);
  return /CurrencyIsoCode/i.test(message) && (code === "INVALID_FIELD" || /No such column/i.test(message));
}

/** Load the user's deals closing this month. Throws if connecting or the deals query fails. */
export async function getMyDeals(target: string, username: string, limit: number): Promise<MyDeals> {
  const conn = await withTimeout(getConnection(target), CONNECT_TIMEOUT_MS, "Connecting to the org");
  const userId = await withTimeout(getCurrentUserId(target, username), USER_ID_TIMEOUT_MS, "Looking up your user");

  const runDeals = (withCurrency: boolean) =>
    withTimeout(
      conn.query<OpportunityRecord>(buildDealsQuery(userId, limit + 1, withCurrency)),
      QUERY_TIMEOUT_MS,
      "Opportunities query",
    );

  const [dealsResult, countResult] = await Promise.allSettled([
    runDeals(true),
    withTimeout(conn.query(buildDealsCountQuery(userId)), QUERY_TIMEOUT_MS, "Opportunities count"),
  ]);

  let records: OpportunityRecord[];
  let defaultCurrency: string | undefined;
  if (dealsResult.status === "fulfilled") {
    records = dealsResult.value.records;
  } else if (isMissingCurrencyField(dealsResult.reason)) {
    // Single-currency org: every amount is in the org's default currency.
    const [retry, currency] = await Promise.all([
      runDeals(false),
      withTimeout(
        conn.query<{ DefaultCurrencyIsoCode?: string | null }>("SELECT DefaultCurrencyIsoCode FROM Organization"),
        QUERY_TIMEOUT_MS,
        "Currency lookup",
      )
        .then((r) => r.records[0]?.DefaultCurrencyIsoCode || undefined)
        .catch(() => undefined),
    ]);
    records = retry.records;
    defaultCurrency = currency;
  } else {
    throw dealsResult.reason;
  }

  const total = countResult.status === "fulfilled" ? countResult.value.totalSize : undefined;
  const deals = sortDeals(records.map((r) => toDeal(r, defaultCurrency))).slice(0, limit);
  return {
    deals,
    total: total !== undefined ? Math.max(total, records.length) : undefined,
    hasMore: records.length > limit || (total ?? 0) > limit,
  };
}

// ---------- Dates ----------

export type DealTiming = "past-due" | "soon" | "later";

/** Days from today's local date to the close date: negative when past due. */
export function daysUntilClose(closeDate: string, now: Date = new Date()): number {
  const close = dayNumberFromIsoDate(closeDate);
  return close === undefined ? 0 : close - localDayNumber(now);
}

export function classifyDeal(deal: Pick<Deal, "closeDate">, now: Date = new Date()): DealTiming {
  const days = daysUntilClose(deal.closeDate, now);
  if (days < 0) return "past-due";
  if (days <= SOON_DAYS) return "soon";
  return "later";
}

/** YYYY-MM-DD for a day number (days since 1970-01-01). */
export function isoDateFromDayNumber(day: number): string {
  return new Date(day * 86400000).toISOString().slice(0, 10);
}

/** The new close date for "Push 1 Week": the later of today (local) and the close date, plus a week. */
export function pushedCloseDate(closeDate: string, now: Date = new Date(), days = PUSH_DAYS): string {
  const close = dayNumberFromIsoDate(closeDate);
  const today = localDayNumber(now);
  return isoDateFromDayNumber(Math.max(today, close ?? today) + days);
}

/** "1 Dec", or "20 Apr 2024" when not in the current year. */
export function formatCloseDate(closeDate: string, now: Date = new Date(), locale?: string): string {
  const day = dayNumberFromIsoDate(closeDate);
  if (day === undefined) return closeDate;
  const date = new Date(day * 86400000);
  const sameYear = date.getUTCFullYear() === now.getFullYear();
  try {
    return date.toLocaleDateString(locale, {
      day: "numeric",
      month: "short",
      year: sameYear ? undefined : "numeric",
      timeZone: "UTC",
    });
  } catch {
    return closeDate;
  }
}

/** "12d late", "Today", "in 3d". */
export function closeWhen(closeDate: string, now: Date = new Date()): string {
  const days = daysUntilClose(closeDate, now);
  if (days < 0) return `${-days}d late`;
  if (days === 0) return "Today";
  return `in ${days}d`;
}

/** "12d late · closes 1 Dec · Prospecting · 10%". */
export function dealTooltip(deal: Deal, now: Date = new Date()): string {
  return [
    closeWhen(deal.closeDate, now),
    `closes ${formatCloseDate(deal.closeDate, now)}`,
    deal.stage,
    deal.probability !== undefined ? `${deal.probability}%` : undefined,
    deal.amount !== undefined ? formatFullAmount(deal.amount, deal.currency) : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
}

// ---------- Amounts ----------

/** Short amount such as "KES 420K" or "1.3M" (no code when the currency is unknown). Empty when there's no amount. */
export function formatShortAmount(amount: number | undefined, currency?: string, locale?: string): string {
  if (amount === undefined || !Number.isFinite(amount)) return "";
  let number: string;
  try {
    number = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(amount);
  } catch {
    number = String(Math.round(amount));
  }
  return currency ? `${currency} ${number}` : number;
}

/** Full amount such as "KES 420,000". */
export function formatFullAmount(amount: number, currency?: string, locale?: string): string {
  let number: string;
  try {
    number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(amount);
  } catch {
    number = String(amount);
  }
  return currency ? `${currency} ${number}` : number;
}

// ---------- Links ----------

export const OPPORTUNITY_LIST_PATH = "/lightning/o/Opportunity/list";
export const MY_OPPORTUNITIES_PATH = "/lightning/o/Opportunity/list?filterName=MyOpportunities";

/** Plain Lightning URL (no sign-in), for Copy Link. */
export function opportunityUrl(instanceUrl: string, id: string): string {
  if (!isSalesforceId(id)) throw new Error("Invalid opportunity ID");
  return `${instanceUrl.replace(/\/+$/, "")}/lightning/r/Opportunity/${id}/view`;
}

// ---------- Push close date (the one write) ----------

/** Set an opportunity's CloseDate (YYYY-MM-DD). Only called from an action after a confirmation. */
export async function updateCloseDate(target: string, id: string, closeDate: string): Promise<void> {
  if (!isSalesforceId(id)) throw new Error("Invalid opportunity ID");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(closeDate)) throw new Error("Invalid close date");
  const conn = await withTimeout(getConnection(target), CONNECT_TIMEOUT_MS, "Connecting to the org");
  const result = await withTimeout(
    conn.sobject("Opportunity").update({ Id: id, CloseDate: closeDate }),
    QUERY_TIMEOUT_MS,
    "Updating the opportunity",
  );
  const outcome = Array.isArray(result) ? result[0] : result;
  if (!outcome?.success) {
    const errors = (outcome as { errors?: Array<{ message?: string } | string> } | undefined)?.errors ?? [];
    const message = errors
      .map((e) => (typeof e === "string" ? e : e.message))
      .filter(Boolean)
      .join("; ");
    throw new Error(message || "Salesforce didn't accept the update");
  }
}
