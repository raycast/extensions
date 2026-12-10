import { redactSecrets } from "@src/lib/redact-secrets";

/**
 * Classifies a widget's load error without ever showing its message: Stripe and network errors can echo request
 * details, so cards only show text built here. No Raycast imports here, so this module is unit tested.
 */

export type WidgetErrorKind = "auth" | "permission" | "network" | "other";

type ErrorLike = { type?: unknown; statusCode?: unknown; code?: unknown; name?: unknown; rawType?: unknown };

const NETWORK_CODES = new Set(["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "EAI_AGAIN", "ENETUNREACH"]);

export const classifyWidgetError = (error: unknown): WidgetErrorKind => {
  if (typeof error !== "object" || error === null) return "other";
  const e = error as ErrorLike;
  if (e.type === "StripeAuthenticationError" || e.statusCode === 401) return "auth";
  if (e.type === "StripePermissionError" || e.statusCode === 403) return "permission";
  if (
    e.type === "StripeConnectionError" ||
    e.name === "FetchError" ||
    (typeof e.code === "string" && NETWORK_CODES.has(e.code)) ||
    (error instanceof TypeError && /fetch|network/i.test(error.message))
  ) {
    return "network";
  }
  return "other";
};

/** Whether cached data may still be shown: a key problem means the cache can't be confirmed to belong to the user. */
export const canKeepCachedData = (kind: WidgetErrorKind): boolean => kind === "network" || kind === "other";

/**
 * What a card says when it has nothing to show because loading failed: a short fixed title, and `label` ("Live · Acme
 * GmbH", or "Live accounts") first in the subtitle, so a cut subtitle loses the advice rather than the account.
 */
export const describeLoadError = (kind: WidgetErrorKind, label: string): { title: string; subtitle: string } => {
  switch (kind) {
    case "auth":
      return { title: "Key Rejected", subtitle: `${label}: update the key` };
    case "permission":
      return { title: "Key Lacks Access", subtitle: `${label}: allow read access` };
    case "network":
      return { title: "Can't Reach Stripe", subtitle: `${label}: check your connection` };
    case "other":
      return { title: "Couldn't Load", subtitle: `${label}: try again later` };
  }
};

/** A log line for a widget error: its kind and, redacted, its message. Never the error object itself. */
export const describeErrorForLog = (error: unknown): string => {
  const kind = classifyWidgetError(error);
  const message = error instanceof Error ? error.message : String(error);
  return `[widget] ${kind}: ${redactSecrets(message).slice(0, 300)}`;
};
