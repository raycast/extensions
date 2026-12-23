/** One read of Mint, as a view shows it: under way or not, its last answer and when that came, or why it failed. */
export type ReadState<T> = { loading: boolean; data?: T; at: number; error?: Error };

/**
 * Reads of Mint a view starts when it needs one, at most one under way (2026-12-22). `usePromise` reads on every
 * opening, or, told not to, never says it is loading; AI Conversations opens on its last answer, reads later, and its
 * actions wait for the read under way.
 */
export function reader<T>(
  run: (signal: AbortSignal) => Promise<T>,
  tell: (next: (last: ReadState<T>) => ReadState<T>) => void,
  clock: () => number = Date.now,
) {
  let out: { end: AbortController; answer: Promise<T> } | undefined;
  /** Reads now; a read under way is stopped. */
  const read = (): void => {
    out?.end.abort();
    const end = new AbortController();
    const mine = { end, answer: run(end.signal) };
    out = mine;
    tell((last) => ({ ...last, loading: true, error: undefined }));
    const over = (next: (last: ReadState<T>) => ReadState<T>) => {
      if (out !== mine) return;
      out = undefined;
      tell(next);
    };
    mine.answer.then(
      (data) => over(() => ({ loading: false, data, at: clock() })),
      (error: unknown) =>
        over((last) => ({
          ...last,
          loading: false,
          error: error instanceof Error ? error : new Error(String(error)),
        })),
    );
  };
  /** The answer of the read under way, or of a new one; a newer read's when that one replaced it; none once closed. */
  const next = async (): Promise<T> => {
    for (;;) {
      if (!out) read();
      const mine = out!;
      try {
        const answer = await mine.answer;
        if (!mine.end.signal.aborted) return answer;
      } catch (error) {
        if (!mine.end.signal.aborted) throw error;
      }
      if (!out) return new Promise<T>(() => undefined);
    }
  };
  /** The view is gone: its read stops. */
  const close = (): void => {
    const mine = out;
    out = undefined;
    mine?.end.abort();
  };
  return { read, next, close };
}
