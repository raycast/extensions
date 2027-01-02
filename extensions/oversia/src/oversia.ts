import { OAuth } from "@raycast/api";
import { OAuthService, getAccessToken } from "@raycast/utils";

export const BASE = "https://oversia.ai";
const CLIENT_ID = "cli_1rCx5sOeIq7uyeGB";

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Oversia",
  providerIcon: "extension-icon.png",
  providerId: "oversia",
  description: "Sign in with your Oversia account. Oversia never lets Raycast say yes for you.",
});

export const oversia = new OAuthService({
  client,
  clientId: CLIENT_ID,
  scope: "decisions",
  authorizeUrl: `${BASE}/oauth/authorize`,
  tokenUrl: `${BASE}/oauth/token`,
  refreshTokenUrl: `${BASE}/oauth/token`,
  bodyEncoding: "url-encoded",
});

export type Ask = {
  id: string;
  answer: "go_ahead" | "wait" | "no";
  answered_by: "yes" | "no" | null;
  expired?: boolean;
  asked_person?: boolean;
  answered_at?: string | null;
  what?: string;
  kind?: string;
  amount?: number;
  currency?: string;
  merchant?: string;
  system?: string;
  reasons?: string[];
  created_at?: string;
  answer_url?: string;
  receipt_url?: string | null;
};

/** Calls Oversia with the signed-in token and turns its errors into plain words. */
export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const { token } = getAccessToken();
  const r = await fetch(`${BASE}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "user-agent": "Oversia-Raycast/1.0",
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (r.status === 423) throw new Error("Stop all is on in Oversia. Nothing can go ahead until you turn it off.");
  if (!r.ok) throw new Error(String(data.message ?? data.say ?? data.error ?? `Oversia answered ${r.status}.`));
  return data as T;
}

export const listAsks = async (status: "waiting" | "answered") =>
  (await api<{ data: Ask[] }>(`/v1/asks?status=${status}&limit=50`)).data ?? [];

export function money(a: Ask) {
  if (!a.amount) return undefined;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: a.currency || "EUR" }).format(a.amount);
  } catch {
    return `${a.amount} ${a.currency ?? ""}`.trim();
  }
}

export function when(iso?: string | null) {
  if (!iso) return undefined;
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
