import { open, Toast } from "@raycast/api";

// Fixed, never taken from a response: the API URL preference can point anywhere.
const BILLING_URL = "https://app.toneclone.ai/billing";
const SUPPORT_EMAIL = "support@toneclone.ai";
const PLAN_NAMES = new Map([
  ["free", "Free"],
  ["personal", "Personal"],
  ["pro", "Pro"],
]);
// Plans with nothing higher to buy. Update when a tier above Pro or paid overage is added.
const TOP_TIER_PLANS = new Set(["pro"]);

export const USAGE_LIMIT_TITLE = "Monthly draft limit reached";

/** The account's monthly draft allowance is spent. Retrying will not help until it resets. */
export class UsageLimitError extends Error {
  constructor(
    message: string,
    readonly action: { title: string; url: string },
  ) {
    super(message);
    this.name = "UsageLimitError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function resetDay(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return undefined;
  return new Date(time).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * The API answers a spent monthly draft allowance with HTTP 429, the same status as request
 * throttling. Only its code, or the exact error text on older servers, tells them apart.
 */
export function usageLimitFromResponse(status: number, body: unknown): UsageLimitError | undefined {
  if (status !== 429 || !isRecord(body)) return undefined;
  if (body.code !== "monthly_draft_limit_exceeded" && body.error !== "Monthly draft limit exceeded") return undefined;

  const details = isRecord(body.details) ? body.details : {};
  const limit = details.monthly_limit;
  const plan = typeof details.plan === "string" ? details.plan : "";
  const planName = PLAN_NAMES.get(plan);
  const reset = resetDay(details.period_end);
  const head =
    typeof limit === "number" && Number.isSafeInteger(limit) && limit > 0
      ? `You've used all ${limit.toLocaleString("en-US")} drafts${planName ? ` on the ${planName} plan` : ""} this month.`
      : "You've reached your monthly draft limit.";

  if (TOP_TIER_PLANS.has(plan)) {
    const resets = reset ? `They reset on ${reset}. Need more sooner?` : "Need more?";
    return new UsageLimitError(`${head} ${resets} Email ${SUPPORT_EMAIL}.`, {
      title: "Email Support",
      url: `mailto:${SUPPORT_EMAIL}`,
    });
  }
  if (planName) {
    return new UsageLimitError(
      `${head} Upgrade at app.toneclone.ai/billing${reset ? `, or wait until ${reset}` : ""}.`,
      { title: "Upgrade Plan", url: BILLING_URL },
    );
  }
  // An unrecognized plan may already be the highest one, so do not promise an upgrade.
  return new UsageLimitError(
    `${head} ${reset ? `They reset on ${reset}. ` : ""}Check your plan at app.toneclone.ai/billing.`,
    { title: "View Plan", url: BILLING_URL },
  );
}

/** Title, message and next step for a spent allowance. Also fits showFailureToast's options. */
export function usageLimitToast(error: UsageLimitError) {
  return {
    title: USAGE_LIMIT_TITLE,
    message: error.message,
    primaryAction: { title: error.action.title, onAction: () => open(error.action.url) },
  };
}

/** Failure toast for a request. A spent allowance gets its own title and an action. */
export function failureToast(error: unknown, title: string, fallback = "Unknown error"): Toast.Options {
  if (error instanceof UsageLimitError) return { style: Toast.Style.Failure, ...usageLimitToast(error) };
  return { style: Toast.Style.Failure, title, message: error instanceof Error ? error.message : fallback };
}
