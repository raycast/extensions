import { isTerminalDeliveryStatus, type Delivery, type OpenBotIssue, type Result } from "./types";

export const DELIVERY_POLL_INTERVAL_MS = 1500;
export const DELIVERY_POLL_MAX_ATTEMPTS = 200;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export type PollResult = { ok: true; delivery: Delivery; timedOut: boolean } | { ok: false; issue: OpenBotIssue };

export async function pollDelivery(options: {
  fetchDelivery: () => Promise<Result<Delivery>>;
  sleep: (ms: number) => Promise<void>;
  intervalMs: number;
  maxAttempts: number;
  shouldContinue?: () => boolean;
  onUpdate?: (delivery: Delivery) => Promise<void> | void;
}): Promise<PollResult> {
  let latest: Delivery | undefined;

  for (let attempt = 0; attempt < options.maxAttempts; attempt += 1) {
    if (options.shouldContinue && !options.shouldContinue()) {
      return latest ? { ok: true, delivery: latest, timedOut: true } : { ok: false, issue: "connection-failed" };
    }

    const result = await options.fetchDelivery();
    if (!result.ok) return result;

    latest = result.value;
    if (options.onUpdate) await options.onUpdate(latest);
    if (isTerminalDeliveryStatus(latest.status)) {
      return { ok: true, delivery: latest, timedOut: false };
    }

    const hasAnotherAttempt = attempt + 1 < options.maxAttempts;
    if (!hasAnotherAttempt) break;
    await options.sleep(options.intervalMs);
  }

  if (!latest) return { ok: false, issue: "invalid-response" };
  return { ok: true, delivery: latest, timedOut: true };
}
