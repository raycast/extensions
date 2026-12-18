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
  /** Locked links need confirm_locked to change their destination, ending or status, or to be deleted. */
  locked: boolean;
  /** Private labels, sorted by name. */
  tags: string[];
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
  if (code === "not_a_member" && type === "oauth" && path !== "/workspace") {
    // The workspace chosen for this sign-in no longer has this person as a
    // member (or its plan dropped members). Go back to their own workspace so
    // the next try works, and say so.
    try {
      await request("/workspace", {
        method: "PUT",
        body: JSON.stringify({ id: null }),
      });
      message =
        "You are no longer a member of the workspace you chose, so Fupi switched back to your own. Try again.";
    } catch {
      // Keep Fupi's own message.
    }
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

/**
 * Pins a request to one workspace with the Workspace-Id header, so its answer
 * always belongs to that workspace, even while the sign-in's choice is being
 * switched. Empty or undefined sends nothing: the sign-in's choice applies.
 */
const inWorkspace = (workspaceId?: string): Record<string, string> =>
  workspaceId ? { "Workspace-Id": workspaceId } : {};

async function json<T>(path: string, init: RequestInit = {}): Promise<T> {
  return (await (await request(path, init)).json()) as T;
}

export interface CreateLinkInput {
  url: string;
  key?: string;
  domain?: string;
  note?: string;
  tags?: string[];
}

/**
 * Makes a link. Pass the same idempotencyKey when retrying one submission, so
 * a request that reached Fupi but lost its answer cannot make a second link.
 */
export function createLink(
  input: CreateLinkInput,
  idempotencyKey: string = randomUUID(),
  workspaceId?: string,
): Promise<Link> {
  const body = Object.fromEntries(
    Object.entries(input).filter(
      ([, v]) =>
        v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0),
    ),
  );
  return json<Link>("/links", {
    method: "POST",
    body: JSON.stringify(body),
    headers: {
      "Idempotency-Key": idempotencyKey,
      ...inWorkspace(workspaceId),
    },
  });
}

export function listLinks(
  q: string,
  cursor?: string,
  limit = 50,
  tag?: string,
  workspaceId?: string,
): Promise<{ data: Link[]; next_cursor: string | null }> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (q) params.set("q", q);
  if (tag) params.set("tag", tag);
  if (cursor) params.set("cursor", cursor);
  return json(`/links?${params}`, { headers: inWorkspace(workspaceId) });
}

export type LinkUpdate = Partial<Pick<Link, "url" | "key" | "note">> & {
  status?: "active" | "disabled";
  /** Replaces the link's tags; [] removes them all. */
  tags?: string[];
};

/**
 * Changes a link. Pass confirmLocked only after the person agreed to change a
 * locked link: Fupi refuses a new destination, ending or status on a locked
 * link without it (link_locked). The note and tags never need it. Never send
 * locked here: Fupi refuses it; use lockLink and unlockLink.
 */
export function updateLink(
  id: string,
  changes: LinkUpdate,
  confirmLocked = false,
): Promise<Link> {
  return json<Link>(`/links/${id}`, {
    method: "PATCH",
    body: JSON.stringify(
      confirmLocked ? { ...changes, confirm_locked: true } : changes,
    ),
  });
}

/** Locks a link, so changing or deleting it needs confirming. Every plan. */
export function lockLink(id: string): Promise<Link> {
  return json<Link>(`/links/${id}/lock`, { method: "POST" });
}

export function unlockLink(id: string): Promise<Link> {
  return json<Link>(`/links/${id}/unlock`, { method: "POST" });
}

/** True when Fupi refused because the link is locked (409 link_locked). */
export const isLockedError = (e: unknown) =>
  e instanceof FupiError && e.code === "link_locked";

export function getLink(id: string): Promise<Link> {
  return json<Link>(`/links/${id}`);
}

/** Deletes a link. A locked link needs confirmLocked, after asking the person. */
export async function deleteLink(
  id: string,
  confirmLocked = false,
): Promise<void> {
  await request(`/links/${id}${confirmLocked ? "?confirm_locked=true" : ""}`, {
    method: "DELETE",
  });
}

export interface Tag {
  name: string;
  /** How many links have it. */
  links: number;
}

/** The workspace's tags, by name (GET /v1/tags). */
export async function listTags(workspaceId?: string): Promise<Tag[]> {
  return (
    await json<{ data: Tag[] }>("/tags", { headers: inWorkspace(workspaceId) })
  ).data;
}

export interface Workspace {
  id: string;
  name: string;
  /** Viewers can read links, stats and QR codes, but not change them. */
  role: "owner" | "manager" | "member" | "viewer";
  owner_email: string | null;
  plan: string;
  /** The account's own workspace. */
  own: boolean;
  /** The workspace requests act in now. */
  current: boolean;
}

/**
 * The workspaces the account can work in, own first. An API key only ever
 * sees (and acts in) its own workspace.
 */
export async function listWorkspaces(): Promise<Workspace[]> {
  return (await json<{ data: Workspace[] }>("/workspaces")).data;
}

/**
 * Chooses the workspace for this sign-in (PUT /v1/workspace). Fupi keeps it
 * for the sign-in, so commands, widgets and AI tools all follow it. Null goes
 * back to the account's own workspace. Not for API keys.
 */
export function chooseWorkspace(id: string | null): Promise<Workspace> {
  return json<Workspace>("/workspace", {
    method: "PUT",
    body: JSON.stringify({ id }),
  });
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

export async function listDomains(workspaceId?: string): Promise<Domain[]> {
  return (
    await json<{ data: Domain[] }>("/domains", {
      headers: inWorkspace(workspaceId),
    })
  ).data;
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
