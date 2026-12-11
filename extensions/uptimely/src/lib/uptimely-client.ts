/**
 * Thin client for Uptimely's public REST API (`/v1`).
 *
 * The routes, fields and error codes mirror the OpenAPI document the Uptimely
 * repo generates from its route descriptors (`packages/contracts/openapi/v1.json`).
 *
 * This file deliberately imports nothing from `@raycast/api`, so the same module
 * runs inside Raycast and under plain Node (see `scripts/live-test.mts`).
 */

export const DEFAULT_BASE_URL = "https://app.getuptimely.com";

export type StatusRef = { name: string; color: string | null };

export type Monitor = {
  id: string;
  name: string;
  description: string | null;
  monitor_type: string;
  status: StatusRef;
  active_monitoring_disabled: boolean;
  failure_threshold: number;
  created_at: string;
  updated_at: string;
};

export type StatusSegment = {
  status: StatusRef;
  starts_at: string;
  ends_at: string | null;
  root_cause: string | null;
};

export type StatusHistory = {
  monitor: { id: string; name: string; monitor_type: string };
  window_days: number;
  data: StatusSegment[];
};

export type IncidentSummary = {
  id: string;
  number: number | null;
  title: string;
  description: string | null;
  state: { name: string; color: string | null; is_resolved: boolean };
  severity: StatusRef | null;
  created_at: string;
  updated_at: string;
};

export type Incident = IncidentSummary & {
  monitors: { id: string; name: string; monitor_type: string }[];
  state_timeline: { state: StatusRef; created_at: string }[];
};

export type MonitorConfigEntry = {
  name: string;
  monitor_type: string;
  description?: string | null;
  url?: string;
  host?: string;
  port?: number;
  dns_record_type?: string;
  monitoring_interval?: string | null;
};

export type MonitorConfigDocument = { version: number; monitors: MonitorConfigEntry[] };

export type Page<T> = { data: T[]; has_more: boolean; next_cursor: string | null };

export type CreateMonitorInput = {
  name: string;
  monitor_type: string;
  description?: string;
  url?: string;
  host?: string;
  port?: number;
  dns_record_type?: string;
  monitoring_interval?: string;
  failure_threshold?: number;
};

export type CreatedMonitor = { id: string; slug: string; name: string; monitor_type: string };

export type MuteResult = { monitor_id: string; alerts_muted_until: string | null };

export type Usage = {
  plan: string;
  period_start: string;
  period_end: string;
  api_requests: { used: number; limit: number; remaining: number };
  burst_per_minute: number;
};

/** Monitor types `POST /v1/monitors` accepts, grouped by the target field each one needs. */
export const URL_MONITOR_TYPES = ["Website", "API", "External Status Page"] as const;
export const HOST_MONITOR_TYPES = ["Ping", "IP", "Port", "DNS", "SSL Certificate", "Domain"] as const;
export const TARGETLESS_MONITOR_TYPES = ["Manual", "Incoming Request", "Incoming Email"] as const;

/** RFC 9457 problem returned by every non-2xx `/v1` response. */
export class UptimelyApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly requestId: string | undefined;

  constructor(status: number, code: string | undefined, message: string, requestId: string | undefined) {
    super(message);
    this.name = "UptimelyApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }

  /** True when the key is missing, wrong or revoked. */
  get isAuthError(): boolean {
    return this.status === 401;
  }

  /** True when the key lacks a write scope or the plan does not include API writes. */
  get isPermissionError(): boolean {
    return this.status === 403;
  }
}

/** A short, user-facing explanation for a failed call. */
export function describeError(error: unknown): string {
  if (error instanceof UptimelyApiError) {
    switch (error.code) {
      case "missing_credentials":
      case "invalid_api_key":
      case "invalid_token":
      case "unsupported_credential_type":
        return "Uptimely did not accept this API key. Check it in the extension preferences.";
      case "insufficient_scope":
        return "This API key does not have the permission this action needs. Create a key with the right scopes in Uptimely.";
      case "feature_not_enabled":
        return "Your Uptimely plan does not include this action through the API. Writes need the Pro plan.";
      case "quota_exhausted":
        return "This project has used its monthly API requests. They reset at the start of next month.";
      case "rate_limited":
        return "Too many requests in a short time. Try again in a minute.";
      case "resource_not_found":
        return "Uptimely could not find that item. It may have been deleted.";
      case "idempotency_in_progress":
        return "The previous attempt is still being processed. Check your monitors before trying again.";
      case "idempotency_key_reused":
        return "This request was already sent with different details. Check your monitors, then try again.";
      default:
        return error.message;
    }
  }
  if (error instanceof Error) return error.message;
  return String(error);
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  idempotencyKey?: string;
};

export class UptimelyClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly userAgent: string;

  constructor(options: { apiKey: string; baseUrl?: string; userAgent?: string }) {
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.userAgent = options.userAgent ?? "uptimely-raycast";
  }

  /** The dashboard address for the project, a monitor or an incident. */
  dashboardUrl(projectSlug: string | undefined, target?: { monitorId?: string; incidentId?: string }): string {
    const slug = projectSlug?.trim();
    if (!slug) return `${this.baseUrl}/dashboard`;
    const base = `${this.baseUrl}/dashboard/${encodeURIComponent(slug)}`;
    if (target?.monitorId) return `${base}/monitors/${target.monitorId}`;
    if (target?.incidentId) return `${base}/incidents/${target.incidentId}`;
    return `${base}/home`;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
      "User-Agent": this.userAgent,
    };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

    let response: Response;
    try {
      response = await fetch(url, {
        method: options.method ?? "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new UptimelyApiError(
        0,
        timedOut ? "timeout" : "network_error",
        timedOut
          ? "Uptimely took too long to answer. Try again."
          : "Could not reach Uptimely. Check your internet connection.",
        undefined,
      );
    }
    const requestId = response.headers.get("x-request-id") ?? undefined;
    const text = await response.text();
    let payload: unknown = undefined;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = undefined;
      }
    }
    if (!response.ok) {
      const problem = (payload ?? {}) as { code?: string; detail?: string; title?: string };
      const message = problem.detail || problem.title || `Uptimely returned HTTP ${response.status}`;
      throw new UptimelyApiError(response.status, problem.code, message, requestId);
    }
    if (text && payload === undefined) {
      // A 2xx that is not JSON (captive portal, proxy page) must not reach callers as `undefined`.
      throw new UptimelyApiError(
        response.status,
        "invalid_response",
        "Uptimely returned an unexpected response.",
        requestId,
      );
    }
    return payload as T;
  }

  /** One page of monitors, name-ascending. */
  listMonitorsPage(params: { limit?: number; after?: string } = {}): Promise<Page<Monitor>> {
    return this.request<Page<Monitor>>("/v1/monitors", { query: { limit: params.limit ?? 100, after: params.after } });
  }

  /**
   * Every monitor in the project (follows the cursor; capped to avoid runaway paging).
   * `truncated` is true when the cap was hit and later monitors (by name) are missing.
   */
  async listAllMonitors(maxPages = 10): Promise<Monitor[] & { truncated: boolean }> {
    const all: Monitor[] = [];
    let after: string | undefined;
    let truncated = false;
    for (let page = 0; page < maxPages; page++) {
      const result = await this.listMonitorsPage({ limit: 100, after });
      all.push(...result.data);
      if (!result.has_more || !result.next_cursor) break;
      after = result.next_cursor;
      if (page === maxPages - 1) truncated = true;
    }
    return Object.assign(all, { truncated });
  }

  getMonitor(monitorId: string): Promise<Monitor> {
    return this.request<Monitor>(`/v1/monitors/${encodeURIComponent(monitorId)}`);
  }

  getStatusHistory(monitorId: string, params: { days?: number; limit?: number } = {}): Promise<StatusHistory> {
    return this.request<StatusHistory>(`/v1/monitors/${encodeURIComponent(monitorId)}/status-history`, {
      query: { days: params.days ?? 30, limit: params.limit ?? 200 },
    });
  }

  /** Targets (URL / host) live only in the config export, keyed by name + type. */
  exportMonitorConfig(): Promise<MonitorConfigDocument> {
    return this.request<MonitorConfigDocument>("/v1/monitors/export");
  }

  createMonitor(input: CreateMonitorInput, idempotencyKey?: string): Promise<CreatedMonitor> {
    return this.request<CreatedMonitor>("/v1/monitors", { method: "POST", body: input, idempotencyKey });
  }

  deleteMonitor(monitorId: string): Promise<{ id: string; deleted: boolean }> {
    return this.request(`/v1/monitors/${encodeURIComponent(monitorId)}`, { method: "DELETE" });
  }

  /** Stops alerting (not probing) for `durationMinutes`; re-issuing replaces the current mute. */
  muteMonitorAlerts(monitorId: string, durationMinutes: number, idempotencyKey?: string): Promise<MuteResult> {
    return this.request<MuteResult>(`/v1/monitors/${encodeURIComponent(monitorId)}/mute`, {
      method: "POST",
      body: { duration_minutes: durationMinutes },
      idempotencyKey,
    });
  }

  unmuteMonitorAlerts(monitorId: string): Promise<MuteResult> {
    return this.request<MuteResult>(`/v1/monitors/${encodeURIComponent(monitorId)}/mute`, { method: "DELETE" });
  }

  listIncidents(params: { limit?: number; after?: string; activeOnly?: boolean } = {}): Promise<Page<IncidentSummary>> {
    return this.request<Page<IncidentSummary>>("/v1/incidents", {
      query: { limit: params.limit ?? 25, after: params.after, active_only: params.activeOnly ? true : undefined },
    });
  }

  getIncident(incidentId: string): Promise<Incident> {
    return this.request<Incident>(`/v1/incidents/${encodeURIComponent(incidentId)}`);
  }

  getUsage(): Promise<Usage> {
    return this.request<Usage>("/v1/usage");
  }
}

/** Runs `fn` over `items` with at most `concurrency` calls in flight. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}
