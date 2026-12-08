import { getPreferenceValues } from "@raycast/api";

const API = "https://api.foxapis.com";

export interface FormDRow {
  accession: string;
  issuer?: string;
  city?: string;
  state?: string;
  industry?: string;
  filed?: string;
  offering_usd?: number;
  sold_usd?: number;
  amendment?: boolean;
  source_url?: string;
}

export interface LayoffRow {
  accession?: string;
  company?: string;
  date?: string;
  kind?: string;
  form?: string;
  source_url?: string;
}

export interface EmailResult {
  email?: string;
  email_status?: string;
  verification?: { status?: string };
}

/** One call to FoxAPIs. A call that fails or returns nothing is not charged; the error text says what happened. */
export async function foxapis<T>(
  path: string,
  init: { query?: Record<string, string>; body?: unknown } = {},
): Promise<T> {
  const { apiKey } = getPreferenceValues<Preferences>();
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(init.query ?? {})) if (v) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method: init.body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (res.status === 401) throw new Error("FoxAPIs did not accept that key. Check it in the extension preferences.");
  if (res.status === 402) throw new Error("Your FoxAPIs account is out of credits.");
  if (!res.ok) throw new Error(`FoxAPIs answered ${res.status}. Nothing is charged for a failed call.`);
  return (await res.json()) as T;
}

export function usd(n?: number): string {
  return typeof n === "number" ? `$${n.toLocaleString("en-US")}` : "not stated";
}

export const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
