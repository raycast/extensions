import { LusorError, type Lusor, type LusorClient } from "@lusor/sdk";
import { randomUUID } from "node:crypto";
import { createAbortError, isConfirmedStartRejection, isTaskId } from "./lusor";

export const START_TIMEOUT_SECONDS = 85;
export const INTERACT_POLL_INTERVAL_MS = 1000;
export const INTERACT_CAPTURE_TIMEOUT_MS = 30000;
const STOP_TIMEOUT_SECONDS = 10;
const STOP_ERROR_RETRIES = 3;
const STOP_NOOP_RETRIES = 15;

export function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function sendDirectStartAttempt(
  client: Pick<LusorClient, "startInteract">,
  phoneId: string,
  direct: Lusor.DirectAction[],
  idempotencyKey: string,
  timeoutSeconds: number,
  timeoutMessage: string,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutSeconds * 1000);
  try {
    // INVARIANT: Keep startInteract separate from caller abort signals so an accepted turn ID is never lost before stop.
    const started = await client.startInteract(
      { device: phoneId, direct, "Idempotency-Key": idempotencyKey },
      { timeoutInSeconds: timeoutSeconds, abortSignal: controller.signal },
    );
    if (!isTaskId(started?.id)) {
      throw new Error("Lusor didn't return an interact task ID.");
    }
    return started.id;
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(timeoutMessage);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function startDirectInteract(
  client: Pick<LusorClient, "startInteract">,
  phoneId: string,
  direct: Lusor.DirectAction[],
  timeoutSeconds = START_TIMEOUT_SECONDS,
  timeoutMessage = "Timed out starting the phone screen read. Try again.",
): Promise<string> {
  const idempotencyKey = randomUUID();
  try {
    return await sendDirectStartAttempt(client, phoneId, direct, idempotencyKey, timeoutSeconds, timeoutMessage);
  } catch (firstError) {
    if (isConfirmedStartRejection(firstError)) {
      throw firstError;
    }
    // INVARIANT: Reconcile once with the same Idempotency-Key so an accepted turn returns its ID without starting a second turn.
    return await sendDirectStartAttempt(client, phoneId, direct, idempotencyKey, timeoutSeconds, timeoutMessage);
  }
}

export async function stopInteractBounded(
  client: Pick<LusorClient, "getInteractStatus" | "stopInteraction">,
  interactId: string,
  errorRetries = STOP_ERROR_RETRIES,
  noopRetries = STOP_NOOP_RETRIES,
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STOP_TIMEOUT_SECONDS * 1000);
  let nextErrorRetries = errorRetries;
  let nextNoopRetries = noopRetries;
  try {
    const stopped = await client.stopInteraction(
      { id: interactId },
      { timeoutInSeconds: STOP_TIMEOUT_SECONDS, abortSignal: controller.signal },
    );
    if (stopped?.status && stopped.status !== "noop") return;
    const status = await client.getInteractStatus(
      { id: interactId },
      { timeoutInSeconds: STOP_TIMEOUT_SECONDS, abortSignal: controller.signal },
    );
    if (status.status !== "processing" || noopRetries <= 0) return;
    nextNoopRetries = noopRetries - 1;
    nextErrorRetries = STOP_ERROR_RETRIES;
  } catch (err) {
    const isRateLimited = err instanceof LusorError && err.statusCode === 429;
    if ((isConfirmedStartRejection(err) && !isRateLimited) || errorRetries <= 0) return;
    nextErrorRetries = errorRetries - 1;
  } finally {
    clearTimeout(timer);
  }
  await sleep(INTERACT_POLL_INTERVAL_MS, undefined);
  return stopInteractBounded(client, interactId, nextErrorRetries, nextNoopRetries);
}
