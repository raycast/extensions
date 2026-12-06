export type ActionGate = {
  invalidate: () => void;
  isCurrent: (token: number) => boolean;
  run: (work: (token: number) => Promise<void>) => Promise<void>;
};

export function createActionGate(): ActionGate {
  let token = 0;
  let tail: Promise<void> = Promise.resolve();

  return {
    invalidate(): void {
      token += 1;
    },
    isCurrent(captured: number): boolean {
      return captured === token;
    },
    run(work: (token: number) => Promise<void>): Promise<void> {
      const captured = token;
      const run = tail.then(
        () => work(captured),
        () => work(captured),
      );
      tail = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
}
