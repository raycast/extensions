import type { Page, Route, Values } from "./types";
import { display } from "./forms";

const POLICY_401_CODES = new Set([
  "E02025",
  "E02086",
  "E02087",
  "E02088",
  "E02089",
  "E02090",
  "E02091",
  "E02092",
  "E02093",
  "E02094",
]);

const CREDENTIAL_403_CODES = new Set(["E02001", "E02035", "E02039", "E02102", "E02103", "E02104", "E02105"]);

export class BirdError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }

  get authenticationRefused(): boolean {
    return this.status === 401 && !POLICY_401_CODES.has(this.code ?? "");
  }

  get credentialRecoveryRecommended(): boolean {
    return this.authenticationRefused || (this.status === 403 && (!this.code || CREDENTIAL_403_CODES.has(this.code)));
  }
}

export function baseUrl(token: string): string {
  const match = /^(?:bk|bt)_([a-z]{2}[0-9]+)_\S+$/.exec(token);
  if (!match)
    throw new Error("Use a current Bird access key, or reconnect Bird. The region is read from the credential.");
  return `https://${match[1]}.platform.bird.com`;
}

export function requestUrl(token: string, route: Route, path: Values = {}, query: Values = {}): URL {
  const routePath = route.path.replace(/\{([^}]+)\}/g, (_, name: string) => {
    const value = path[name];
    if (typeof value !== "string" || value.trim() === "" || value === "." || value === "..")
      throw new Error(`Choose ${name.replaceAll("_", " ")}.`);
    return encodeURIComponent(value);
  });
  const url = new URL(baseUrl(token) + routePath);
  for (const field of route.query) {
    const value = query[field.name];
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      if (field.joined) url.searchParams.set(field.name, value.map(String).join(","));
      else for (const item of value) url.searchParams.append(field.name, String(item));
    } else if (typeof value === "object") {
      for (const [key, item] of Object.entries(value)) url.searchParams.set(`${field.name}[${key}]`, String(item));
    } else url.searchParams.set(field.name, String(value));
  }
  return url;
}

export function errorMessage(status: number, response: unknown): string {
  const raw = response && typeof response === "object" ? (response as Values) : {};
  const error = raw.error && typeof raw.error === "object" ? (raw.error as Values) : raw;
  const parts = [error.param ? `${display(error.param)}: ${display(error.message)}` : display(error.message)];
  if (error.remediation) parts.push(display(error.remediation));
  if (Array.isArray(error.details))
    for (const detail of error.details as Values[])
      parts.push([detail.param, detail.message].filter(Boolean).join(": "));
  if (status === 401 && !error.remediation && !POLICY_401_CODES.has(String(error.code)))
    parts.push("Reconnect Bird or replace the expired access key in extension preferences.");
  if (status === 403 && !error.remediation)
    parts.push("Check this connection's permissions for the requested resource.");
  return parts.filter(Boolean).join("\n") || `Bird returned HTTP ${status}.`;
}

export async function request(
  token: string,
  route: Route,
  options: {
    path?: Values;
    query?: Values;
    body?: Values;
    idempotencyKey?: string;
    signal?: AbortSignal;
  } = {},
  send: typeof fetch = fetch,
): Promise<Values> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  if (options.body) headers["Content-Type"] = "application/json";
  if (route.idempotency) {
    if (!options.idempotencyKey) throw new Error("This request must have an idempotency key.");
    headers["Idempotency-Key"] = options.idempotencyKey;
  }
  const response = await send(requestUrl(token, route, options.path, options.query), {
    method: route.method,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    // A credential must never follow a redirect to a different host.
    redirect: "error",
    signal: options.signal ?? AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let result: unknown = {};
  if (text) {
    try {
      result = JSON.parse(text);
    } catch {
      throw new Error(`Bird returned an unreadable response (HTTP ${response.status}).`);
    }
  }
  if (!response.ok) {
    const error = result && typeof result === "object" ? (result as Values).error : undefined;
    const code = error && typeof error === "object" ? (error as Values).code : undefined;
    throw new BirdError(
      response.status,
      errorMessage(response.status, result),
      typeof code === "string" ? code : undefined,
    );
  }
  if (!result || typeof result !== "object" || Array.isArray(result))
    throw new Error("Bird returned an unexpected response.");
  return result as Values;
}

export function page(response: Values): Page {
  if (!Array.isArray(response.data)) throw new Error("Bird returned an unexpected list response.");
  const data = response.data as Values[];
  const has_more = typeof response.next_cursor === "string" && response.next_cursor.length > 0;
  const next_cursor = has_more ? (response.next_cursor as string) : undefined;
  if (data.some((row) => !row || typeof row !== "object" || Array.isArray(row)))
    throw new Error("Bird returned an unexpected list item.");
  return { data, has_more, next_cursor };
}
