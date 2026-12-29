import { randomUUID } from "crypto";
import { MAX_MESSAGE_BODY_BYTES } from "./automation";
import { parseAgents, parseDelivery, parsePending, parseReceipt } from "./parsers";
import type {
  Agent,
  AutomationReadResult,
  Delivery,
  MessageReceipt,
  OpenBotIssue,
  PendingSnapshot,
  Result,
} from "./types";

export type FetchInit = {
  method: string;
  headers: Record<string, string>;
  body?: string;
};

export type FetchResponse = {
  status: number;
  text: () => Promise<string>;
};

export type FetchLike = (url: string, init: FetchInit) => Promise<FetchResponse>;

export type OpenBotClient = {
  listAgents: () => Promise<Result<Agent[]>>;
  pending: (agentId: string) => Promise<Result<PendingSnapshot>>;
  sendMessage: (agentId: string, text: string, clientMessageId: string) => Promise<Result<MessageReceipt>>;
  delivery: (agentId: string, deliveryId: string) => Promise<Result<Delivery>>;
};

const ALLOWED_ROUTES: { method: "GET" | "POST"; pattern: RegExp }[] = [
  { method: "GET", pattern: /^\/v1\/agents$/ },
  { method: "GET", pattern: /^\/v1\/agents\/[^/]+\/pending$/ },
  { method: "POST", pattern: /^\/v1\/agents\/[^/]+\/messages$/ },
  { method: "GET", pattern: /^\/v1\/agents\/[^/]+\/deliveries\/[^/]+$/ },
];

/** v1 calls only the documented read, send, and delivery routes. */
export function isAllowedRoute(method: string, routePath: string): boolean {
  return ALLOWED_ROUTES.some((route) => route.method === method && route.pattern.test(routePath));
}

export function createClientMessageId(): string {
  return `raycast-${randomUUID()}`;
}

export function scrubSecret(value: string | null, secret: string): string | null {
  if (value === null) return null;
  let next = value.replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
  if (secret.length >= 16 && next.includes(secret)) {
    next = next.split(secret).join("[redacted]");
  }
  return next;
}

function encodeId(value: string): string | null {
  if (!value.trim() || value.includes("\0")) return null;
  return encodeURIComponent(value);
}

const REQUEST_TIMEOUT_MS = 15_000;

async function defaultFetch(url: string, init: FetchInit): Promise<FetchResponse> {
  const response = await fetch(url, {
    method: init.method,
    headers: init.headers,
    body: init.body,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  return { status: response.status, text: () => response.text() };
}

function scrubUnknown(value: unknown, secret: string): unknown {
  if (typeof value === "string") return scrubSecret(value, secret);
  if (Array.isArray(value)) return value.map((item) => scrubUnknown(item, secret));
  if (value && typeof value === "object") {
    const next: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      next[key] = scrubUnknown(item, secret);
    }
    return next;
  }
  return value;
}

function failureStatus(status: number): OpenBotIssue | null {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not-found";
  if (status === 413) return "payload-too-large";
  if (status === 429) return "rate-limited";
  if (status >= 200 && status < 300) return null;
  return "invalid-response";
}

export function createOpenBotClient(deps: {
  readCredentials: () => AutomationReadResult;
  fetchImpl?: FetchLike;
}): OpenBotClient {
  const fetchImpl = deps.fetchImpl ?? defaultFetch;

  async function request(
    method: "GET" | "POST",
    routePath: string,
    body: string | undefined,
    allowRetry: boolean
  ): Promise<Result<unknown>> {
    if (!isAllowedRoute(method, routePath)) {
      return { ok: false, issue: "route-not-allowed" };
    }

    const credentials = deps.readCredentials();
    if (!credentials.ok) return credentials;

    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${credentials.token}`,
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let response: FetchResponse;
    try {
      response = await fetchImpl(`${credentials.baseUrl}${routePath}`, { method, headers, body });
    } catch {
      return { ok: false, issue: "connection-failed" };
    }

    if (response.status === 401 && allowRetry) {
      return request(method, routePath, body, false);
    }

    const issue = failureStatus(response.status);
    if (issue) return { ok: false, issue };

    let raw = "";
    try {
      raw = await response.text();
    } catch {
      return { ok: false, issue: "invalid-response" };
    }

    if (!raw.trim()) return { ok: false, issue: "invalid-response" };

    try {
      return { ok: true, value: scrubUnknown(JSON.parse(raw) as unknown, credentials.token) };
    } catch {
      return { ok: false, issue: "invalid-response" };
    }
  }

  return {
    async listAgents() {
      const result = await request("GET", "/v1/agents", undefined, true);
      if (!result.ok) return result;
      const agents = parseAgents(result.value);
      if (!agents) return { ok: false, issue: "invalid-response" };
      return { ok: true, value: agents };
    },

    async pending(agentId) {
      const encoded = encodeId(agentId);
      if (!encoded) return { ok: false, issue: "not-found" };
      const result = await request("GET", `/v1/agents/${encoded}/pending`, undefined, true);
      if (!result.ok) return result;
      const pending = parsePending(result.value);
      if (!pending) return { ok: false, issue: "invalid-response" };
      return { ok: true, value: pending };
    },

    async sendMessage(agentId, text, clientMessageId) {
      const encoded = encodeId(agentId);
      if (!encoded) return { ok: false, issue: "not-found" };
      const payload = JSON.stringify({ text, clientMessageId });
      if (Buffer.byteLength(payload, "utf8") > MAX_MESSAGE_BODY_BYTES) {
        return { ok: false, issue: "payload-too-large" };
      }
      const result = await request("POST", `/v1/agents/${encoded}/messages`, payload, true);
      if (!result.ok) return result;
      const receipt = parseReceipt(result.value);
      if (!receipt) return { ok: false, issue: "invalid-response" };
      return { ok: true, value: receipt };
    },

    async delivery(agentId, deliveryId) {
      const encodedAgent = encodeId(agentId);
      const encodedDelivery = encodeId(deliveryId);
      if (!encodedAgent || !encodedDelivery) return { ok: false, issue: "not-found" };
      const result = await request("GET", `/v1/agents/${encodedAgent}/deliveries/${encodedDelivery}`, undefined, true);
      if (!result.ok) return result;
      const delivery = parseDelivery(result.value);
      if (!delivery) return { ok: false, issue: "invalid-response" };
      return { ok: true, value: delivery };
    },
  };
}
