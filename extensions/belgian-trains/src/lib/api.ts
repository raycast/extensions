import { ApiError } from "./errors";
import { parseConnections, parseLiveboard, parseStations } from "./parse";
import type { Connection, Departure, Language, Station } from "./types";

export const API_BASE = "https://api.irail.be/v1";
export const VERSION = "1.0.0";
/** Public project website sent to iRail as a contact. [TO CONFIRM]: none exists yet. */
export const PROJECT_WEBSITE = "https://anthonybaetens.com/";
export const USER_AGENT = `BelgianTrainsRaycast/${VERSION} (${PROJECT_WEBSITE || "Raycast extension, no project website yet"})`;

const MIN_INTERVAL_MS = 350;
const TIMEOUT_MS = 10_000;
const DEFAULT_RETRY_AFTER_SECONDS = 30;

export interface CooldownStore {
  get(): number;
  set(until: number): void;
}

export interface ApiOptions {
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  cooldown?: CooldownStore;
}

function memoryCooldown(): CooldownStore {
  let value = 0;
  return { get: () => value, set: (until) => (value = until) };
}

export function createApi(options: ApiOptions = {}) {
  const doFetch = options.fetch ?? ((input: string | URL | Request, init?: RequestInit) => fetch(input, init));
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const cooldown = options.cooldown ?? memoryCooldown();
  const inFlight = new Map<string, Promise<unknown>>();
  let nextSlot = 0;

  function assertNotCoolingDown() {
    const until = cooldown.get();
    if (until > now()) throw new ApiError("rate-limited", "Rate limited by iRail.", until);
  }

  async function send(url: string, path: string): Promise<unknown> {
    assertNotCoolingDown();
    // Space request starts so this process stays under 3 requests per second.
    const start = Math.max(now(), nextSlot);
    nextSlot = start + MIN_INTERVAL_MS;
    if (start > now()) await sleep(start - now());
    assertNotCoolingDown();

    let response: Response;
    let body: string;
    try {
      response = await doFetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      body = await response.text();
    } catch (error) {
      throw new ApiError("offline", error instanceof Error ? error.message : "Network request failed.");
    }

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after")) || DEFAULT_RETRY_AFTER_SECONDS;
      const until = now() + retryAfter * 1000;
      cooldown.set(until);
      throw new ApiError("rate-limited", "Rate limited by iRail.", until);
    }

    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      json = undefined;
    }

    if (!response.ok) {
      const message = (json as { message?: unknown } | undefined)?.message;
      const detail = typeof message === "string" ? message : `iRail answered with HTTP ${response.status}.`;
      // Only a connection search documents 404 as "no journey".
      if (response.status === 404 && path === "connections") throw new ApiError("no-route", detail);
      if (response.status === 400) throw new ApiError("bad-request", detail);
      throw new ApiError("server", detail);
    }
    if (json === undefined) throw new ApiError("invalid-response", "iRail did not return JSON.");
    return json;
  }

  function get(path: string, params: Record<string, string>): Promise<unknown> {
    const url = `${API_BASE}/${path}?${new URLSearchParams({ ...params, format: "json" })}`;
    let pending = inFlight.get(url);
    if (!pending) {
      pending = send(url, path).finally(() => inFlight.delete(url));
      inFlight.set(url, pending);
    }
    return pending;
  }

  return {
    async stations(lang: Language): Promise<Station[]> {
      return parseStations(await get("stations", { lang }));
    },
    async connections(from: string, to: string, lang: Language): Promise<Connection[]> {
      try {
        return parseConnections(await get("connections", { from, to, timesel: "departure", results: "6", lang }));
      } catch (error) {
        if (error instanceof ApiError && error.kind === "no-route") return [];
        throw error;
      }
    },
    async liveboard(id: string, lang: Language): Promise<Departure[]> {
      return parseLiveboard(await get("liveboard", { id, arrdep: "departure", lang }));
    },
  };
}

export type Api = ReturnType<typeof createApi>;
