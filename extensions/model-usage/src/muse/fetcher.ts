import { httpFetch } from "../agents/http.ts";
import type { MuseError, MuseUsage, MuseWindow } from "./types.ts";

/** The request the Muse CLI makes at startup; its answer carries the subscription quota. */
const MUSE_KEY_API = "https://api.meta.ai/muse-code/key";
const UNAUTHORIZED_MESSAGE = "Muse Code login expired. Run `muse login`, then refresh.";

type Result = { usage: MuseUsage | null; error: MuseError | null };

function parseWindow(value: unknown): MuseWindow | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object") return undefined;
  const { used_percent: used, resets_at: resetsAt } = value as { used_percent?: unknown; resets_at?: unknown };
  if (typeof used !== "number" || !Number.isFinite(used)) return undefined;
  return {
    usedPercent: Math.min(100, Math.max(0, used)),
    resetsAt:
      typeof resetsAt === "number" && Number.isFinite(resetsAt) ? new Date(resetsAt * 1000).toISOString() : null,
  };
}

/**
 * Reads only the fields this extension shows. The response also contains a live Model API key
 * (`api_key`), which is deliberately never read, stored or logged.
 */
export function parseMuseResponse(data: unknown): Result {
  if (!data || typeof data !== "object") {
    return { usage: null, error: { type: "parse_error", message: "Muse Code returned an unexpected response." } };
  }
  const body = data as Record<string, unknown>;
  if (body.is_subs_active !== true) {
    return {
      usage: null,
      error: { type: "no_subscription", message: "No active Muse Code subscription on this account." },
    };
  }

  const usage = (body.subs_usage ?? null) as Record<string, unknown> | null;
  const session = parseWindow(usage?.window);
  const weekly = parseWindow(usage?.weekly);
  if (session === undefined || weekly === undefined) {
    return {
      usage: null,
      error: { type: "parse_error", message: "Muse Code returned usage in an unexpected format." },
    };
  }

  return {
    usage: {
      plan: typeof body.subs_tier_name === "string" && body.subs_tier_name ? body.subs_tier_name : null,
      email: typeof body.user_email === "string" && body.user_email ? body.user_email : null,
      usageReported: usage !== null && typeof usage === "object",
      session,
      weekly,
      requiresPayment: body.require_payment === true,
    },
    error: null,
  };
}

export async function fetchMuseUsage(token: string): Promise<Result> {
  const response = await httpFetch({
    url: MUSE_KEY_API,
    method: "POST",
    token,
    headers: { Accept: "application/json", "Content-Type": "application/json", "x-api-version": "1.0.0" },
    body: JSON.stringify({ onboard: false }),
    unauthorizedMessage: UNAUTHORIZED_MESSAGE,
    forbiddenMessage: UNAUTHORIZED_MESSAGE,
  });
  if (response.error) return { usage: null, error: response.error };
  return parseMuseResponse(response.data);
}
