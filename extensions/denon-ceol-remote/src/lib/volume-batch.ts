export const VOLUME_PAUSE_MS = 180;

// Take the accumulated steps only once the receiver is available.
export function createVolumeBatch(schedule: (take: () => number) => void) {
  let steps = 0;
  let queued = false;
  let timer: ReturnType<typeof setTimeout>;
  function take() {
    const delta = steps;
    steps = 0;
    queued = false;
    return delta;
  }
  return {
    press(delta: 1 | -1) {
      steps += delta;
      if (queued) return;
      clearTimeout(timer);
      if (steps)
        timer = setTimeout(() => {
          queued = true;
          schedule(take);
        }, VOLUME_PAUSE_MS);
    },
    cancel() {
      clearTimeout(timer);
      steps = 0;
    },
  };
}

export function createReceiverQueue() {
  let tail = Promise.resolve();
  return <T>(work: () => Promise<T>) => {
    const result = tail.then(work);
    tail = result.then(
      () => {},
      () => {},
    );
    return result;
  };
}
