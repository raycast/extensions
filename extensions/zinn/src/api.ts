/**
 * The Zinn Digital public API, as this Raycast extension uses it.
 *
 * Paths and field names follow `openapi/openapi.yaml` in the Zinn platform repository
 * (`/v1/containers`, `/v1/sites`). This module imports nothing from `@raycast/api`, so the
 * unit tests drive it directly with a fake `fetch`.
 */

import { createHash } from "node:crypto";

export type AppStatus =
  "created" | "deploying" | "running" | "failed" | "suspended" | "sleeping" | "deleting" | "deleted";

export interface ContainerApp {
  id: string;
  name: string;
  slug: string;
  host: string;
  plan: string;
  status: AppStatus;
  status_detail?: string;
  custom_domains?: string[];
  current_release?: number | null;
  updated_at?: string;
}

export interface ContainerRelease {
  number: number;
  image: string;
  status: string;
  detail?: string;
  rollback_of?: number | null;
  created_at: string;
}

export interface ContainerLogs {
  lines: number;
  previous: boolean;
  pods: { pod: string; ready: boolean; restarts: number; text: string }[];
}

export interface Site {
  id: string;
  name?: string;
  primary_domain: string;
  status: string;
  stack_type?: string;
  plan_name?: string;
  product_line?: string;
}

export type ApiFailureKind = "auth" | "forbidden" | "payment" | "not_found" | "invalid" | "server" | "network";

export class ApiFailure extends Error {
  constructor(
    readonly kind: ApiFailureKind,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiFailure";
  }
}

export const DEFAULT_API_BASE = "https://api.zinndigital.com";
export const DASHBOARD_BASE = "https://app.zinndigital.com";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function normalBase(baseUrl: string | undefined): string {
  return (baseUrl?.trim() || DEFAULT_API_BASE).replace(/\/+$/, "");
}

/**
 * A cache key per account: a short hash of the key plus the API address. Cached lists of one
 * organization are never shown after switching to another key; the secret never enters the cache.
 */
export function accountCacheKey(apiKey: string, baseUrl?: string): string {
  return `${createHash("sha256").update(apiKey.trim()).digest("hex").slice(0, 16)}@${normalBase(baseUrl)}`;
}

/** API keys are per organization: `zdk_live_…` (or `zdk_test_…` for a sandbox key). */
export function looksLikeApiKey(value: string): boolean {
  return /^zdk_(live|test)_[A-Za-z0-9_-]{8,}$/.test(value.trim());
}

export function failureKind(status: number): ApiFailureKind {
  if (status === 401) return "auth";
  if (status === 403) return "forbidden";
  if (status === 402) return "payment";
  if (status === 404) return "not_found";
  if (status >= 400 && status < 500) return "invalid";
  return "server";
}

/** The API's error envelope carries a human `detail` (or `message`); fall back to the status. */
export function errorDetail(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    for (const key of ["detail", "message", "error"]) {
      const v = b[key];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
  }
  return `HTTP ${status}`;
}

/** What to tell the user, per failure kind: each one asks for a different next step. */
export function failureHint(kind: ApiFailureKind): string {
  switch (kind) {
    case "auth":
      return "The API key was refused. Create a new one in the Zinn dashboard under Developers, then paste it into this extension's preferences.";
    case "forbidden":
      return "This API key cannot do that. Use a key with write access for this organization.";
    case "payment":
      return "The account needs attention in billing before this can run.";
    case "not_found":
      return "Not found. It may have been deleted, or it belongs to another organization.";
    case "network":
      return "Could not reach the Zinn API. Check your connection and try again.";
    case "invalid":
      return "The request was refused. The message says why.";
    default:
      return "Something went wrong on our side. Try again in a minute.";
  }
}

export interface ClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
}

interface CallInit {
  body?: unknown;
  idempotencyKey?: string;
}

export class ZinnClient {
  private readonly base: string;
  private readonly key: string;
  private readonly fetchImpl: typeof globalThis.fetch;
  private org: string | undefined;

  constructor(opts: ClientOptions) {
    this.base = normalBase(opts.baseUrl);
    let url: URL;
    try {
      url = new URL(this.base);
    } catch {
      throw new ApiFailure("invalid", 0, `The API Address "${this.base}" is not a web address`);
    }
    // The key travels as a bearer token: never in clear text, except to this machine.
    if (url.protocol !== "https:" && !(url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname))) {
      throw new ApiFailure("invalid", 0, "The API Address must start with https:// (plain http only for localhost)");
    }
    this.key = opts.apiKey.trim();
    this.fetchImpl = opts.fetch ?? globalThis.fetch;
  }

  private async call<T>(method: "GET" | "POST", path: string, init: CallInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.key}`,
      Accept: "application/json",
      "User-Agent": "zinn-raycast/1.0",
    };
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.base}${path}`, {
        method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
    } catch (err) {
      throw new ApiFailure("network", 0, err instanceof Error ? err.message : String(err));
    }
    const text = await res.text();
    let body: unknown = undefined;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = undefined;
      }
    }
    if (!res.ok) throw new ApiFailure(failureKind(res.status), res.status, errorDetail(body, res.status));
    return body as T;
  }

  /**
   * The organization the key belongs to. A key also reaches every sub-account under its org, and
   * `/v1/containers` answers an EMPTY list when the request does not name one org of several, so
   * the app list always names the key's own org.
   */
  async keyOrg(): Promise<string> {
    if (!this.org) {
      const body = await this.call<{ org_id?: string }>("GET", "/v1/api-keys/current");
      if (!body.org_id)
        throw new ApiFailure("server", 200, "The API did not say which organization this key belongs to");
      this.org = body.org_id;
    }
    return this.org;
  }

  async listApps(): Promise<ContainerApp[]> {
    const org = await this.keyOrg();
    const body = await this.call<{ results?: ContainerApp[] }>(
      "GET",
      `/v1/containers?org_id=${encodeURIComponent(org)}`,
    );
    return body.results ?? [];
  }

  /** One app, read now (never from the list cache): its `current_release` is the live one. */
  async getApp(appId: string): Promise<ContainerApp> {
    return this.call<ContainerApp>("GET", `/v1/containers/${encodeURIComponent(appId)}`);
  }

  async releases(appId: string): Promise<ContainerRelease[]> {
    const body = await this.call<{ results?: ContainerRelease[] }>(
      "GET",
      `/v1/containers/${encodeURIComponent(appId)}/releases`,
    );
    return body.results ?? [];
  }

  async rollback(appId: string, release: number, idempotencyKey: string): Promise<ContainerRelease> {
    return this.call<ContainerRelease>("POST", `/v1/containers/${encodeURIComponent(appId)}/rollback`, {
      body: { release },
      idempotencyKey,
    });
  }

  async logs(appId: string, lines = 200): Promise<ContainerLogs> {
    return this.call<ContainerLogs>("GET", `/v1/containers/${encodeURIComponent(appId)}/logs?lines=${lines}`);
  }

  /** Every site the key can read, following the cursor to the end (never a silent first page). */
  async listSites(search = "", maxPages = 50): Promise<Site[]> {
    const out: Site[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < maxPages; page++) {
      const q = new URLSearchParams({ limit: "100" });
      if (search.trim()) q.set("search", search.trim());
      if (cursor) q.set("cursor", cursor);
      const body = await this.call<{ data?: Site[]; page?: { has_more?: boolean; next_cursor?: string | null } }>(
        "GET",
        `/v1/sites?${q.toString()}`,
      );
      out.push(...(body.data ?? []));
      if (!body.page?.has_more || !body.page.next_cursor) return out;
      cursor = body.page.next_cursor;
    }
    return out;
  }
}

/** The address visitors use: the first custom domain, else the free `*.zinndeploy.app` host. */
export function liveUrl(app: Pick<ContainerApp, "host" | "custom_domains">): string {
  const domain = app.custom_domains?.find((d) => typeof d === "string" && d.trim());
  return `https://${(domain ?? app.host).trim()}`;
}

export function siteUrl(site: Pick<Site, "primary_domain">): string {
  return `https://${site.primary_domain.trim()}`;
}

export function siteDashboardUrl(site: Pick<Site, "id">): string {
  return `${DASHBOARD_BASE}/sites/${encodeURIComponent(site.id)}`;
}

/** The app's own page in the dashboard (route `deploy/:appId`); the list page when there is no app. */
export function appDashboardUrl(app?: Pick<ContainerApp, "id">): string {
  return app ? `${DASHBOARD_BASE}/deploy/${encodeURIComponent(app.id)}` : `${DASHBOARD_BASE}/deploy`;
}

/**
 * Since this moment the API marks a release "live" only once its own instances are ready, and
 * "superseded" with an empty `detail` only when it was live before. Earlier records do not carry
 * that proof: some were replaced before they ran and say nothing about it.
 */
export const GO_LIVE_PROVEN_SINCE = Date.parse("2026-12-28T03:00:00Z");

/**
 * Positive proof that a release went live: it is live, or it was live and a newer one replaced it.
 * Anything else (an older record, an unreadable date, any `detail` at all) is not proof.
 */
export function wentLive(r: Pick<ContainerRelease, "status" | "detail" | "created_at">): boolean {
  if (!(Date.parse(r.created_at) >= GO_LIVE_PROVEN_SINCE)) return false;
  return r.status === "live" || (r.status === "superseded" && r.detail?.trim() === "");
}

/**
 * The release a one-click rollback goes back to: the newest release older than the current one
 * that is proven to have gone live (see `wentLive`). `null` when there is none.
 */
export function previousRelease(
  releases: ContainerRelease[],
  current: number | null | undefined,
): ContainerRelease | null {
  if (!current) return null;
  const older = releases.filter((r) => r.number < current && wentLive(r)).sort((a, b) => b.number - a.number);
  return older[0] ?? null;
}

/** Logs from every pod, each block headed by its pod name, as Markdown for a Detail view. */
export function logsMarkdown(logs: ContainerLogs): string {
  if (!logs.pods.length) return "No running instance yet, so there are no logs to show.";
  return logs.pods
    .map((p) => {
      const head = `### ${p.pod}${p.ready ? "" : " (not ready)"}${p.restarts ? ` · ${p.restarts} restarts` : ""}`;
      const body = p.text.replace(/```/g, "'''").trimEnd() || "(no output yet)";
      return `${head}\n\n\`\`\`\n${body}\n\`\`\``;
    })
    .join("\n\n");
}

/** The colour family a status is shown in. */
export function statusTone(status: string): "green" | "yellow" | "red" | "grey" {
  if (status === "running" || status === "active") return "green";
  if (["deploying", "created", "sleeping", "provisioning", "pending"].includes(status)) return "yellow";
  if (["failed", "suspended", "error"].includes(status)) return "red";
  return "grey";
}
