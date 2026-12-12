import { environment } from "@raycast/api";
import { getAccessToken } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { signOut } from "./auth";

export const APP_URL = "https://app.fupi.to";
const API_URL = `${APP_URL}/v1`;

export type LinkStatus = "active" | "disabled" | "blocked";

export interface Link {
  id: string;
  short_url: string;
  domain: string;
  key: string;
  url: string;
  note: string | null;
  status: LinkStatus;
  clicks: number;
  created_at: string;
  last_clicked_at: string | null;
}

export interface Domain {
  id: string;
  hostname: string;
  kind: "system" | "custom";
  status: string;
}

export interface Count {
  value: string | null;
  count: number;
}

export interface Stats {
  days: number;
  daily: { day: string; clicks: number; scans: number }[];
  countries: Count[];
  devices: Count[];
  referrers: Count[];
  total: number;
  bots: number;
}

/** An error from the Fupi API, with its stable code (see /v1/openapi.json). */
export class FupiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "FupiError";
  }
}

let ownToken: { token: string; type: "oauth" | "personal" } | undefined;

/**
 * For widgets, which run without withAccessToken: use this token for every
 * request from now on. Commands and AI tools leave it unset.
 */
export function setToken(token: string, type: "oauth" | "personal") {
  ownToken = { token, type };
}

async function request(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  // Set by withAccessToken (the API key, or the token from signing in), or by
  // setToken in a widget.
  const { token, type } = ownToken ?? getAccessToken();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (res.ok) return res;

  let code = "server_error";
  let message = `Fupi answered ${res.status}.`;
  try {
    const body = (await res.json()) as {
      error?: { code?: string; message?: string };
    };
    code = body.error?.code ?? code;
    message = body.error?.message ?? message;
  } catch {
    // Not JSON; keep the generic message.
  }
  if (code === "unauthorized") {
    if (type === "personal") {
      message =
        "The API key is wrong or revoked. Fix it in the extension preferences, or clear it to sign in instead.";
    } else {
      // The session ended or was revoked: forget it so the next run signs in again.
      await signOut();
      message = "Your Fupi sign-in has ended. Sign in again to continue.";
    }
  }
  throw new FupiError(code, message, res.status);
}

async function json<T>(path: string, init: RequestInit = {}): Promise<T> {
  return (await (await request(path, init)).json()) as T;
}

export interface CreateLinkInput {
  url: string;
  key?: string;
  domain?: string;
  note?: string;
}

/**
 * Makes a link. Pass the same idempotencyKey when retrying one submission, so
 * a request that reached Fupi but lost its answer cannot make a second link.
 */
export function createLink(
  input: CreateLinkInput,
  idempotencyKey: string = randomUUID(),
): Promise<Link> {
  const body = Object.fromEntries(
    Object.entries(input).filter(([, v]) => v !== undefined && v !== ""),
  );
  return json<Link>("/links", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Idempotency-Key": idempotencyKey },
  });
}

export function listLinks(
  q: string,
  cursor?: string,
  limit = 50,
): Promise<{ data: Link[]; next_cursor: string | null }> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (q) params.set("q", q);
  if (cursor) params.set("cursor", cursor);
  return json(`/links?${params}`);
}

export type LinkUpdate = Partial<Pick<Link, "url" | "key" | "note">> & {
  status?: "active" | "disabled";
};

export function updateLink(id: string, changes: LinkUpdate): Promise<Link> {
  return json<Link>(`/links/${id}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
}

export function getLink(id: string): Promise<Link> {
  return json<Link>(`/links/${id}`);
}

export async function deleteLink(id: string): Promise<void> {
  await request(`/links/${id}`, { method: "DELETE" });
}

export function getStats(id: string, days = 30): Promise<Stats> {
  return json<Stats>(`/links/${id}/stats?days=${days}`);
}

export function findLink(key: string, domain?: string): Promise<Link> {
  const params = new URLSearchParams({ key });
  if (domain) params.set("domain", domain);
  return json<Link>(`/links/lookup?${params}`);
}

/** How much of the plan's allowance of new links is used (GET /v1/usage). */
export interface Usage {
  plan: string;
  plan_name: string;
  /** Null when the plan has no monthly limit. */
  links_per_month: number | null;
  links_this_month: number;
  links_remaining: number | null;
  resets_at: string;
  /** New links allowed in any 24 hours while the account is new; else null. */
  links_per_day: number | null;
  /** Links made in the last 24 hours (a rolling day). */
  links_today: number;
}

export function getUsage(): Promise<Usage> {
  return json("/usage");
}

export const linkPage = (link: Pick<Link, "id">) =>
  `${APP_URL}/links/${link.id}`;

export async function listDomains(): Promise<Domain[]> {
  return (await json<{ data: Domain[] }>("/domains")).data;
}

export interface DnsRecord {
  type: "CNAME" | "TXT";
  name: string;
  value: string;
  purpose: "route" | "ownership";
}

export interface CustomDomain {
  id: string;
  hostname: string;
  kind: "custom";
  status: "pending" | "active" | "blocked";
  stage: "dns" | "certificate" | "active" | "blocked";
  dns_records: DnsRecord[];
  root_url: string | null;
  check_error: string | null;
  checked_at: string | null;
  verified_at: string | null;
  created_at: string;
  active_links: number;
}

export function getDomain(id: string): Promise<CustomDomain> {
  return json<CustomDomain>(`/domains/${id}`);
}

export function addDomain(hostname: string): Promise<CustomDomain> {
  return json<CustomDomain>("/domains", {
    method: "POST",
    body: JSON.stringify({ hostname }),
  });
}

export function checkDomain(id: string): Promise<CustomDomain> {
  return json<CustomDomain>(`/domains/${id}/check`, { method: "POST" });
}

export function setDomainRoot(
  id: string,
  rootUrl: string | null,
): Promise<CustomDomain> {
  return json<CustomDomain>(`/domains/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ root_url: rootUrl }),
  });
}

export function removeDomain(
  id: string,
): Promise<{ removed: boolean; links_disabled: number }> {
  return json(`/domains/${id}`, { method: "DELETE" });
}

/** Saves the link's QR code as a PNG in the extension's support folder and returns the file path. */
export async function downloadQr(link: Link, size = 512): Promise<string> {
  const res = await request(`/links/${link.id}/qr?format=png&size=${size}`);
  const file = join(
    environment.supportPath,
    `qr-${link.domain}-${link.key}.png`,
  );
  await mkdir(environment.supportPath, { recursive: true });
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

/** The first http or https address in the text, if any. */
export function findUrl(text: string | undefined): string | undefined {
  const m = text?.trim().match(/https?:\/\/[^\s<>"']+/i);
  return m?.[0];
}
