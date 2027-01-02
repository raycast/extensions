// AbortSignal helpers that work across Raycast's bundled Node runtimes.
// Avoids hard dependency on AbortSignal.any / AbortSignal.timeout (Node 20.3+),
// falling back to a manual implementation when unavailable.

type AbortSignalWithReason = AbortSignal & { reason?: unknown };
type AbortSignalStaticPartial = Partial<{
  any: (signals: AbortSignal[]) => AbortSignal;
  timeout: (ms: number) => AbortSignal;
}>;

const AbortSignalExt = AbortSignal as unknown as AbortSignalStaticPartial;

/**
 * Combine multiple abort signals into one that fires when ANY source aborts.
 * The abort `reason` is propagated from the first source that fires.
 */
export function combineSignals(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignalExt.any === "function") {
    return AbortSignalExt.any(signals);
  }
  const controller = new AbortController();
  for (const signal of signals as AbortSignalWithReason[]) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }
    signal.addEventListener("abort", () => controller.abort(signal.reason), {
      once: true,
    });
  }
  return controller.signal;
}

/** A signal that aborts itself after `ms` milliseconds. */
export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignalExt.timeout === "function") {
    return AbortSignalExt.timeout(ms);
  }
  const controller = new AbortController();
  const handle = setTimeout(
    () => controller.abort(new Error("Request timed out.")),
    ms,
  );
  // Do not keep the event loop alive solely for the timer (e.g. in tests).
  if (typeof handle === "object" && handle && "unref" in handle) {
    (handle as { unref?: () => void }).unref?.();
  }
  return controller.signal;
}

/** True when an error represents an abort/cancellation rather than a failure. */
export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error &&
      (error.name === "AbortError" || /timed out|aborted/i.test(error.message)))
  );
}
