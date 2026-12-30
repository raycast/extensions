export type ConnectionErrorKind =
  | "configuration"
  | "authentication"
  | "subscription"
  | "account"
  | "conflict"
  | "not_found"
  | "rate_limit"
  | "unavailable"
  | "timeout"
  | "response";

export class MetrixError extends Error {
  constructor(
    public readonly kind: ConnectionErrorKind,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "MetrixError";
  }
}

const ACCOUNT_ERROR_CODES = new Set([
  "account_session_expired",
  "email_verification_required",
  "device_not_active",
  "device_verification_failed",
  "account_closed",
]);

const CONFLICT_MESSAGES: Record<string, string> = {
  panel_unavailable: "This dashboard does not provide an interactive panel.",
  desktop_app_unavailable: "Enable standalone desktop app mode for this dashboard in Metrix.Bar settings (Plus).",
  dashboard_disabled: "This dashboard is disabled. Enable it first and try again.",
  registry_disabled: "This registry is disabled. Enable it in Metrix.Bar’s Registries settings.",
};

const STATUS_ERRORS: Record<number, readonly [ConnectionErrorKind, string]> = {
  401: ["authentication", "Check the API token in extension preferences and Metrix.Bar’s Agent settings."],
  404: ["not_found", "The requested item was not found in Metrix.Bar. Refresh and try again."],
  410: ["account", "Your Metrix.Bar Plus account is closed. Open Account settings in Metrix.Bar."],
  429: ["rate_limit", "Too many requests to Metrix.Bar. Wait a moment and try again."],
  503: ["unavailable", "Metrix.Bar service is temporarily unavailable. Try again shortly."],
  504: ["timeout", "Metrix.Bar timed out while completing the request. Try again."],
};

function parseProblemCode(body: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(body);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      "code" in parsed &&
      typeof parsed.code === "string" &&
      /^[a-z0-9_]{1,64}$/u.test(parsed.code)
    ) {
      return parsed.code;
    }
  } catch {
    // Response bodies may contain private data; ignore unparseable bodies.
  }
  return undefined;
}

export function mapStatusError(status: number, body: string): MetrixError {
  const code = parseProblemCode(body);

  if (status === 403) {
    if (code === "subscription_required") {
      return new MetrixError(
        "subscription",
        "This action requires Metrix.Bar Plus or exceeded the Free plan limit. Open Account settings in Metrix.Bar.",
        code,
      );
    }
    if (code && ACCOUNT_ERROR_CODES.has(code)) {
      return new MetrixError(
        "account",
        "Check your Metrix.Bar Plus account status in Metrix.Bar’s Account settings.",
        code,
      );
    }
    return new MetrixError(
      "authentication",
      "Check the API token in extension preferences and Metrix.Bar’s Agent settings.",
      code,
    );
  }

  if (status === 409) {
    return new MetrixError(
      "conflict",
      (code && CONFLICT_MESSAGES[code]) ||
        "Metrix.Bar could not complete this action right now. Refresh and try again.",
      code,
    );
  }

  const mapped = STATUS_ERRORS[status];
  if (mapped) {
    return new MetrixError(mapped[0], mapped[1], code);
  }

  return new MetrixError(
    "response",
    "The local API could not complete the request. Check the API URL and try again.",
    code,
  );
}
