import type { CodexUsage } from "./types.ts";

/**
 * The tightest of the five-hour, weekly and code-review windows, clamped to 0–100, so the badge
 * shows what the account can actually still use (0 when no window is reported). A healthy 5h
 * window must not hide an exhausted weekly one.
 *
 * Credits are left out on purpose: subscription plans often report a zero balance while their
 * windows are fully usable.
 */
export function effectiveRemainingPercent(snapshot: CodexUsage): number {
  const reported = [snapshot.fiveHourLimit, snapshot.weeklyLimit, snapshot.codeReviewLimit].flatMap((window) =>
    window ? [window.percentageRemaining] : [],
  );
  if (reported.length === 0) return 0;
  const tightest = Math.min(...reported);
  return Math.min(100, Math.max(0, tightest));
}
