import { getRemainingPercentOrNull } from "../agents/format.ts";
import { httpFetch } from "../agents/http.ts";
import type { VercelTokenPassError, VercelTokenPassUsage, VercelTokenPassWindow } from "./types.ts";

const VERCEL_CREDITS_API = "https://ai-gateway.vercel.sh/v1/credits";
const UNAUTHORIZED_MESSAGE =
  "Vercel AI Gateway rejected this API key. Update the Vercel AI Gateway API key in extension settings.";
const FORBIDDEN_MESSAGE =
  "Vercel AI Gateway denied access to usage for this key. Token Pass-scoped keys can't read /v1/credits — use a standard AI Gateway API key from the same team.";
const NO_TOKEN_PASS_MESSAGE =
  "No active Vercel Token Pass for this API key's team. Subscribe to Token Pass in Vercel AI Gateway, or use a key from a team with Token Pass.";

type VercelTokenPassResult = {
  usage: VercelTokenPassUsage | null;
  error: VercelTokenPassError | null;
};

function parseError(message: string): VercelTokenPassResult {
  return { usage: null, error: { type: "parse_error", message } };
}

/** Decimal amounts arrive as strings ("4.9995") or numbers; anything negative or non-decimal is malformed. */
function parseAmount(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : undefined;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function parseIsoDate(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return Number.isNaN(Date.parse(trimmed)) ? undefined : trimmed;
}

function parseWindow(value: unknown): VercelTokenPassWindow | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const limit = parseAmount(record.limit);
  const used = parseAmount(record.used);
  const startedAt = parseIsoDate(record.started_at);
  const resetsAt = parseIsoDate(record.resets_at);
  if (limit === undefined || limit === null || used === undefined || used === null) return undefined;
  if (startedAt === undefined || resetsAt === undefined) return undefined;
  return {
    limit,
    used,
    percentageRemaining: getRemainingPercentOrNull(Math.max(0, limit - used), limit),
    startedAt,
    resetsAt,
  };
}

/**
 * Parse the Token Pass portion of `GET /v1/credits`. AI Gateway credits (`balance`,
 * `total_used`) are intentionally ignored: only `token_pass` is considered.
 */
export function parseVercelTokenPassCredits(data: unknown): VercelTokenPassResult {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return parseError("Invalid Vercel AI Gateway credits response.");
  }

  const root = data as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(root, "token_pass") || root.token_pass === null) {
    return { usage: null, error: { type: "no_token_pass", message: NO_TOKEN_PASS_MESSAGE } };
  }
  if (typeof root.token_pass !== "object" || Array.isArray(root.token_pass)) {
    return parseError("Invalid Vercel Token Pass data in the credits response.");
  }

  const pass = root.token_pass as Record<string, unknown>;
  const remaining = parseAmount(pass.remaining);
  if (remaining === undefined) {
    return parseError("Invalid remaining Token Pass balance in the Vercel credits response.");
  }
  if (remaining === null) {
    return {
      usage: null,
      error: {
        type: "unavailable",
        message: "Vercel couldn't read this team's Token Pass balance right now. Try refreshing in a moment.",
      },
    };
  }

  const granted = parseAmount(pass.granted);
  if (granted === undefined) {
    return parseError("Invalid granted Token Pass allowance in the Vercel credits response.");
  }
  const resetsAt = parseIsoDate(pass.resets_at);
  if (resetsAt === undefined) {
    return parseError("Invalid Token Pass reset time in the Vercel credits response.");
  }
  const window = parseWindow(pass.window);
  if (window === undefined) {
    return parseError("Invalid Token Pass 5-hour window in the Vercel credits response.");
  }

  return {
    usage: {
      remaining,
      granted,
      percentageRemaining: granted !== null && granted > 0 ? getRemainingPercentOrNull(remaining, granted) : null,
      resetsAt,
      window,
    },
    error: null,
  };
}

export async function fetchVercelTokenPassUsage(apiKey: string): Promise<VercelTokenPassResult> {
  const { data, error, status } = await httpFetch({
    url: VERCEL_CREDITS_API,
    token: apiKey,
    headers: { Accept: "application/json" },
    unauthorizedMessage: UNAUTHORIZED_MESSAGE,
    // A team with zero AI Gateway credits may still have an active Token Pass.
    okStatuses: [402],
  });
  if (status === 403) {
    return { usage: null, error: { type: "forbidden", message: FORBIDDEN_MESSAGE } };
  }
  if (error) return { usage: null, error };

  const result = parseVercelTokenPassCredits(data);
  if (status === 402 && result.error) {
    return {
      usage: null,
      error: {
        type: "unknown",
        message:
          "Vercel AI Gateway returned HTTP 402 without Token Pass data. Check that the key belongs to a team with an active Token Pass.",
      },
    };
  }
  return result;
}
