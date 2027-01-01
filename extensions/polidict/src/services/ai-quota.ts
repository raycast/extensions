import { open, showToast, Toast } from "@raycast/api";
import { BadRequestError } from "../api/rest-client";
import type { AiQuota } from "../api/user-client";
import { getSiteUrl } from "../api/config";
import { AI_DAILY_LIMIT_ERROR } from "../utils";

export interface AiQuotaState {
  limit: number;
  remaining: number;
}

/** Today's free AI allowance; null when AI is unlimited or the server does not report it. */
export function currentAiQuota(quota: AiQuota | null | undefined, now = new Date()): AiQuotaState | null {
  if (quota == null) return null;
  // A profile fetched before the daily reset still reports the previous day's
  // use; cached profiles hold resetAt as a string.
  const remaining = new Date(quota.resetAt).getTime() <= now.getTime() ? quota.limit : quota.remaining;
  return { limit: quota.limit, remaining: Math.max(0, remaining) };
}

export function isAiQuotaSpent(quota: AiQuotaState | null): boolean {
  return quota?.remaining === 0;
}

export function formatAiQuota({ limit, remaining }: AiQuotaState): string {
  return remaining > 0
    ? `${remaining} of ${limit} free AI requests left today`
    : `You've used today's ${limit} free AI requests`;
}

export function isAiLimitError(error: unknown): boolean {
  return error instanceof BadRequestError && error.errorDetails?.errorCode === "AI_DAILY_LIMIT_REACHED";
}

/** Turns a toast (or a new one) into the daily-limit message with a Get Plus action. */
export async function showAiLimitToast(existing?: Toast): Promise<void> {
  const toast =
    existing ??
    (await showToast({
      style: Toast.Style.Failure,
      title: AI_DAILY_LIMIT_ERROR.title,
    }));
  toast.style = Toast.Style.Failure;
  toast.title = AI_DAILY_LIMIT_ERROR.title;
  toast.message = AI_DAILY_LIMIT_ERROR.description;
  toast.primaryAction = {
    title: "Get Polidict Plus",
    onAction: () => open(`${getSiteUrl()}/pricing`),
  };
}
