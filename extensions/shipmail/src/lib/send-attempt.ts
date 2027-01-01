export type SendAttempt<T> = {
  readonly fingerprint: string;
  readonly idempotencyKey: string;
  readonly prepared: Promise<T>;
};

export function sendAttempt<T>(
  holder: { current: SendAttempt<T> | undefined },
  fingerprint: string,
  prepare: () => Promise<T>,
  newKey: () => string,
): SendAttempt<T> {
  const previous = holder.current;
  if (previous?.fingerprint === fingerprint) return previous;
  const attempt: SendAttempt<T> = {
    fingerprint,
    idempotencyKey: newKey(),
    prepared: prepare().catch((error: unknown) => {
      if (holder.current === attempt) holder.current = undefined;
      throw error;
    }),
  };
  holder.current = attempt;
  return attempt;
}
