/**
 * Creates a gate that limits how often an expensive write happens.
 * The first call is let through, later calls only when `minIntervalMs` has passed since the last accepted one.
 */
export function createWriteThrottle(minIntervalMs: number, now: () => number = Date.now): () => boolean {
  let lastWriteAt: number | undefined;
  return () => {
    const current = now();
    if (lastWriteAt !== undefined && current - lastWriteAt < minIntervalMs) {
      return false;
    }
    lastWriteAt = current;
    return true;
  };
}
