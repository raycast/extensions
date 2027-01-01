// Plain HTTP client for the SolidPing REST API. It has no Raycast dependency so
// that it can be exercised from a script (see scripts/smoke-test.ts).

import { Check, CheckResult, CreateCheckInput, Incident, Me } from "./types";

export interface ClientConfig {
  serverUrl: string;
  token: string;
  organization?: string;
}

interface ApiErrorBody {
  title?: string;
  code?: string;
  detail?: string;
  fields?: { name: string; message: string }[];
}

export class SolidPingError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "SolidPingError";
  }
}

const MAX_PAGES = 20;

export class SolidPingClient {
  readonly baseUrl: string;
  private readonly token: string;
  private org?: string;

  constructor(config: ClientConfig) {
    this.baseUrl = normalizeUrl(config.serverUrl);
    this.token = config.token.trim();
    this.org = config.organization?.trim() || undefined;
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new SolidPingError(`Cannot reach ${this.baseUrl}: ${(error as Error).message}`, 0);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    if (!response.ok) {
      let parsed: ApiErrorBody = {};
      try {
        parsed = JSON.parse(text) as ApiErrorBody;
      } catch {
        // Not JSON (proxy error page...): fall back to the status line.
      }
      throw new SolidPingError(errorMessage(response.status, parsed), response.status, parsed.code);
    }
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** The current user, with the organization the token belongs to. */
  me(): Promise<Me> {
    return this.request<Me>("GET", "/api/v1/auth/me");
  }

  /** Organization slug: the configured one, or the token's organization. */
  async organization(): Promise<string> {
    if (!this.org) {
      const me = await this.me();
      const slug = me.organization?.slug ?? me.organizations?.[0]?.slug;
      if (!slug) {
        throw new SolidPingError("This token is not attached to any organization", 0);
      }
      this.org = slug;
    }
    return this.org;
  }

  private async orgPath(suffix: string): Promise<string> {
    return `/api/v1/orgs/${encodeURIComponent(await this.organization())}${suffix}`;
  }

  /** Every check of the organization, with its last result. */
  async listChecks(): Promise<Check[]> {
    const checks: Check[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({ with: "last_result,last_status_change", limit: "100", sort: "group" });
      if (cursor) params.set("cursor", cursor);
      const res = await this.request<{ data: Check[]; pagination?: { cursor?: string } }>(
        "GET",
        await this.orgPath(`/checks?${params}`),
      );
      checks.push(...(res.data ?? []));
      cursor = res.pagination?.cursor;
      if (!cursor || !res.data?.length) break;
    }
    return checks;
  }

  async getCheck(uid: string): Promise<Check> {
    return this.request<Check>("GET", await this.orgPath(`/checks/${encodeURIComponent(uid)}`));
  }

  /** Most recent raw results of a check, newest first. */
  async listResults(checkUid: string, size = 20): Promise<CheckResult[]> {
    const params = new URLSearchParams({
      checkUid,
      periodType: "raw",
      size: String(size),
      with: "durationMs,region,output",
    });
    const res = await this.request<{ data: CheckResult[] }>("GET", await this.orgPath(`/results?${params}`));
    return res.data ?? [];
  }

  async createCheck(input: CreateCheckInput): Promise<Check> {
    return this.request<Check>("POST", await this.orgPath("/checks"), input);
  }

  /** Incidents in the given states ("active", "resolved"), newest first. */
  async listIncidents(state = "active", size = 100): Promise<Incident[]> {
    const params = new URLSearchParams({ state, with: "check", size: String(size) });
    const res = await this.request<{ data: Incident[] }>("GET", await this.orgPath(`/incidents?${params}`));
    return res.data ?? [];
  }

  async acknowledgeIncident(uid: string): Promise<Incident> {
    return this.request<Incident>("POST", await this.orgPath(`/incidents/${encodeURIComponent(uid)}/ack`));
  }

  async unacknowledgeIncident(uid: string): Promise<Incident> {
    return this.request<Incident>("POST", await this.orgPath(`/incidents/${encodeURIComponent(uid)}/unack`));
  }

  async resolveIncident(uid: string): Promise<Incident> {
    return this.request<Incident>("POST", await this.orgPath(`/incidents/${encodeURIComponent(uid)}/resolve`));
  }

  // Dashboard links

  async dashboardUrl(): Promise<string> {
    return `${this.baseUrl}/d/orgs/${encodeURIComponent(await this.organization())}`;
  }

  async checkUrl(check: Pick<Check, "uid">): Promise<string> {
    return `${await this.dashboardUrl()}/checks/${check.uid}`;
  }

  async incidentUrl(incident: Pick<Incident, "uid">): Promise<string> {
    return `${await this.dashboardUrl()}/incidents/${incident.uid}`;
  }
}

export function normalizeUrl(url: string | undefined): string {
  const trimmed = (url ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) return "https://solidping.io";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function errorMessage(status: number, body: ApiErrorBody): string {
  if (status === 401) return "Invalid or expired API token";
  if (status === 403) return body.title ?? "This token is not allowed to do that";
  const fields = body.fields?.map((f) => `${f.name}: ${f.message}`).join(", ");
  const parts = [body.title ?? `HTTP ${status}`, body.detail, fields].filter(Boolean);
  return parts.join(" - ");
}
