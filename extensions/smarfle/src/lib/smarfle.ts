import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

export const API = "https://www.smarfle.com/api/v1";
export const APP = "https://www.smarfle.com";

export type Address = {
  street: string | null;
  unit: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
};

export type Customer = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  address: Address;
  notes: string | null;
  tags: string[];
  created_at: string;
};

export type Job = {
  id: string;
  title: string | null;
  description: string | null;
  status: string;
  priority: string | null;
  scheduled_date: string | null;
  scheduled_time: string | null;
  duration_minutes: number | null;
  customer_id: string | null;
  agreed_price: number | null;
  address: Address;
  created_at: string;
};

export type Invoice = {
  id: string;
  number: string | null;
  status: string;
  customer_id: string | null;
  total: number | null;
  currency: string;
  issue_date: string | null;
  due_date: string | null;
  paid_at: string | null;
  created_at: string;
};

export type Service = {
  id: string;
  name: string | null;
  price: number | null;
  duration_minutes: number | null;
  active: boolean;
};

export type Account = {
  business: { id: string; name: string | null; timezone: string | null };
  key: { name: string; scope: "read" | "write" };
};

export type ListResponse<T> = { data: T[]; has_more: boolean; next_cursor: string | null };

export function authHeaders(): Record<string, string> {
  const { apiKey } = getPreferenceValues<Preferences>();
  return { Authorization: `Bearer ${apiKey.trim()}`, Accept: "application/json" };
}

/** Turns Smarfle's error body into a message a person can act on. */
export async function parseResponse<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!res.ok) {
    if (res.status === 401)
      throw new Error("Smarfle did not accept the API key. Check it in this extension's preferences.");
    if (res.status === 403)
      throw new Error(
        body?.error?.message || "This API key is read only. Create a Read and write key in Smarfle to add things.",
      );
    if (res.status === 429) throw new Error("Too many requests in a minute. Try again shortly.");
    throw new Error(body?.error?.message || `Smarfle answered with error ${res.status}.`);
  }
  return body as T;
}

export async function apiGet<T>(path: string): Promise<T> {
  return parseResponse<T>(await fetch(API + path, { headers: authHeaders() }));
}

export async function apiPost<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(API + path, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseResponse<T>(res);
}

/** A paginated list URL for useFetch: Smarfle pages with next_cursor, up to 100 a page. */
export function listUrl(path: string, params: Record<string, string | undefined> = {}) {
  return (options: { cursor?: string }) => {
    const qs = new URLSearchParams({ limit: "100" });
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    if (options.cursor) qs.set("cursor", options.cursor);
    return `${API}${path}?${qs.toString()}`;
  };
}

export function mapList<T>(result: ListResponse<T>) {
  return {
    data: result.data,
    hasMore: result.has_more && !!result.next_cursor,
    cursor: result.next_cursor ?? undefined,
  };
}

export function customerName(c: Pick<Customer, "first_name" | "last_name" | "company_name">): string {
  const person = [c.first_name, c.last_name].filter(Boolean).join(" ").trim();
  return person || c.company_name || "Unnamed customer";
}

export function formatAddress(a: Address | null | undefined): string {
  if (!a) return "";
  const street = [a.street, a.unit].filter(Boolean).join(" ");
  const cityLine = [a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [street, cityLine].filter(Boolean).join(", ");
}

export function money(amount: number | null | undefined, currency = "usd"): string {
  if (amount === null || amount === undefined) return "";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(amount);
}

/** "2026-12-22" as "Tue, Dec 22" (the date is a calendar day, so it is read as UTC to avoid shifting). */
export function formatDay(date: string | null): string {
  if (!date) return "No date";
  const d = new Date(`${date}T00:00:00Z`);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** "14:30:00" as "2:30 PM". */
export function formatTime(time: string | null): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  const d = new Date(Date.UTC(2000, 0, 1, h, m || 0));
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
}

/** Today's date (YYYY-MM-DD) in the business's time zone, plus `days`. */
export function businessDay(timezone: string | null | undefined, days = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone || undefined }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function statusLabel(status: string): string {
  return status.replace(/_/g, " ").replace(/^./, (s) => s.toUpperCase());
}

/**
 * Names for the customers on a list of jobs or invoices. Fetched once per customer, ten at a time, and cached, so a
 * week of jobs stays well under the API's 120 calls a minute.
 */
export function useCustomerNames(ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((id): id is string => !!id))].sort().slice(0, 80);
  return useCachedPromise(
    async (key: string) => {
      const names: Record<string, Customer> = {};
      const list = key ? key.split(",") : [];
      for (let i = 0; i < list.length; i += 10) {
        await Promise.all(
          list.slice(i, i + 10).map(async (id) => {
            try {
              names[id] = await apiGet<Customer>(`/customers/${id}`);
            } catch {
              // A customer that can't be read just shows without a name.
            }
          }),
        );
      }
      return names;
    },
    [unique.join(",")],
    { keepPreviousData: true },
  );
}
