import { FetchLike } from "../lib/transport/http";
import { Profile } from "../lib/types";

export interface MockCall {
  url: string;
  init?: RequestInit;
  body?: Record<string, unknown>;
}

export interface MockResponse {
  status: number;
  body?: unknown;
  text?: string;
  headers?: Record<string, string>;
  url?: string;
}

export function createMockFetch(handler: (call: MockCall) => MockResponse | Promise<MockResponse>): {
  fetchImpl: FetchLike;
  calls: MockCall[];
} {
  const calls: MockCall[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    let body: Record<string, unknown> | undefined;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body) as Record<string, unknown>;
      } catch {
        body = undefined;
      }
    }
    const call: MockCall = { url, init, body };
    calls.push(call);
    const result = await handler(call);
    const text = result.text ?? (result.body !== undefined ? JSON.stringify(result.body) : "");
    const headers = result.headers
      ? {
          get: (name: string) => result.headers?.[name.toLowerCase()] ?? result.headers?.[name] ?? null,
        }
      : undefined;
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      text: async () => text,
      headers,
      url: result.url,
    } as unknown as Response;
  };
  return { fetchImpl, calls };
}

export const testProfile: Profile = {
  id: "profile-1",
  name: "Test",
  url: "https://example.odoo.com/",
  database: "testdb",
  login: "admin",
  apiKey: "secret-key",
  createdAt: "2026-01-01T00:00:00.000Z",
};

export function headersOf(init?: RequestInit): Record<string, string> {
  return (init?.headers ?? {}) as Record<string, string>;
}
