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

const ANSWERS = ["go_ahead", "wait", "no"];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** An ask only counts when Oversia sent its id and a known answer. */
const isAsk = (v: unknown): v is Ask =>
  isRecord(v) && typeof v.id === "string" && v.id !== "" && ANSWERS.includes(v.answer as string);

/** Calls Oversia with the signed-in token and turns its errors into plain words. */
async function api(path: string, init?: { method?: string; body?: unknown }): Promise<unknown> {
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
  const text = await r.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = undefined;
  }
  if (r.status === 423) throw new Error("Stop all is on in Oversia. Nothing can go ahead until you turn it off.");
  if (!r.ok) {
    const e = isRecord(data) ? data : {};
    throw new Error(String(e.message ?? e.say ?? e.error ?? `Oversia answered ${r.status}.`));
  }
  if (data === undefined) throw new Error("Oversia's answer could not be read. Nothing is confirmed.");
  return data;
}

/** Sends one ask. Throws unless Oversia confirms it. */
export async function createAsk(body: Record<string, unknown>): Promise<Ask> {
  const data = await api("/v1/asks", { method: "POST", body });
  if (!isAsk(data)) throw new Error("Oversia did not confirm this ask. Check Oversia before you go on.");
  return data;
}

export async function listAsks(status: "waiting" | "answered"): Promise<Ask[]> {
  const data = await api(`/v1/asks?status=${status}&limit=50`);
  if (!isRecord(data) || !Array.isArray(data.data) || !data.data.every(isAsk)) {
    throw new Error("Oversia sent a list that could not be read. Try again.");
  }
  return data.data;
}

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
