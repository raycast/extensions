import { httpFetch } from "../agents/http.ts";
import type { OpencodegoError, OpencodegoUsage, OpencodegoWindowUsage } from "./types.ts";

// Only the "opencode-go" auth entry is accepted: a bare "opencode" Zen key may not
// have Go entitlement, and would skip the not_configured state and fail with an opaque 403.
export const OPENCODEGO_OPENCODE_KEY = "opencode-go";

const USAGE_URL = "https://opencode.ai/zen/go/v1/usage";
const WINDOW_NAMES = ["rolling", "weekly", "monthly"] as const;

/** The rolling window's length: an unused window reports a reset this far after the request. */
const ROLLING_WINDOW_MS = 5 * 60 * 60 * 1000;
/** How far from exactly one window away a reset may be and still count as that made-up reset. */
const PLACEHOLDER_SLACK_MS = 60 * 1000;

const REJECTED_KEY = "OpenCode Go rejected the API key. Update it in extension settings.";
const NO_SUBSCRIPTION =
  "This API key's account has no OpenCode Go subscription. Use the key from the account that has Go, in extension settings.";

type OpencodegoResult = { usage: OpencodegoUsage | null; error: OpencodegoError | null };
type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const unreadable = (message: string): OpencodegoResult => ({ usage: null, error: { type: "parse_error", message } });

/** A window as the API sends it, or null when its share used is missing or its reset isn't text. */
function readWindow(raw: unknown): OpencodegoWindowUsage | null {
  if (!isFields(raw)) return null;
  const { status, percent, resetsAt } = raw;
  if (typeof percent !== "number" || !Number.isFinite(percent)) return null;
  if (resetsAt !== undefined && resetsAt !== null && typeof resetsAt !== "string") return null;
  return {
    ...(typeof status === "string" && { status }),
    percent: Math.min(100, Math.max(0, percent)),
    resetsAt: resetsAt ?? null,
  };
}

/**
 * Drops the made-up reset of an unused rolling window. With nothing in the window to roll off, the API
 * answers `resetsAt = now + 5h` on every request, which would read as "Resets In ~5h" forever. A window
 * with real usage anchors its reset to its oldest request, so it stays strictly inside the 5 hours.
 * `capturedAt` is the server's clock for the response (its Date header), else when it was received; the
 * check only holds at that moment, so it runs when the response arrives, never when it's shown.
 */
export function dropPlaceholderRollingReset(window: OpencodegoWindowUsage, capturedAt: number): OpencodegoWindowUsage {
  if (window.percent !== 0 || window.resetsAt === null) return window;
  const offset = Date.parse(window.resetsAt) - capturedAt;
  // NaN (an unreadable reset) fails the comparison and is kept as reported.
  const isPlaceholder = Math.abs(offset - ROLLING_WINDOW_MS) <= PLACEHOLDER_SLACK_MS;
  return isPlaceholder ? { ...window, resetsAt: null } : window;
}

/** `capturedAt` (epoch ms) is when the reading was taken; without it, the rolling reset is kept as reported. */
export function parseOpencodegoUsageResponse(body: unknown, capturedAt?: number): OpencodegoResult {
  const container = isFields(body) ? body.usage : undefined;
  if (!isFields(container)) return unreadable("OpenCode Go returned usage in an unexpected format.");

  const windows: Partial<Record<(typeof WINDOW_NAMES)[number], OpencodegoWindowUsage>> = {};
  for (const name of WINDOW_NAMES) {
    const window = readWindow(container[name]);
    if (window === null) return unreadable(`OpenCode Go returned no ${name} usage.`);
    windows[name] = window;
  }
  const { rolling, weekly, monthly } = windows as OpencodegoUsage;
  const settledRolling = capturedAt === undefined ? rolling : dropPlaceholderRollingReset(rolling, capturedAt);
  return { usage: { rolling: settledRolling, weekly, monthly }, error: null };
}

/** OpenCode answers a key without a Go subscription with a 403 whose body names an EntitlementError. */
export function isEntitlementError(body: unknown): boolean {
  const error = isFields(body) ? body.error : undefined;
  return isFields(error) && error.type === "EntitlementError";
}

export async function fetchOpencodegoUsage(apiKey: string): Promise<OpencodegoResult> {
  const reply = await httpFetch({
    url: USAGE_URL,
    token: apiKey.trim(),
    unauthorizedMessage: REJECTED_KEY,
    forbiddenMessage: REJECTED_KEY,
  });
  if (reply.error === null) return parseOpencodegoUsageResponse(reply.data, reply.serverDate ?? Date.now());

  // Only an EntitlementError means a valid key without Go; any other 403 is a rejected key.
  const noSubscription =
    reply.status === 403 && reply.error.type === "unauthorized" && isEntitlementError(reply.errorBody);
  return { usage: null, error: noSubscription ? { type: "forbidden", message: NO_SUBSCRIPTION } : reply.error };
}
