interface BrowserScan<T> {
  controller: AbortController;
  promise: Promise<T>;
  consumers: number;
  settled: boolean;
}

/** Each caller owns its wait; only the last departing caller cancels shared work. */
function joinScan<T>(scan: BrowserScan<T>, signal?: AbortSignal): Promise<T> {
  scan.consumers++;
  return new Promise((resolve, reject) => {
    let complete = false;
    function finish(callback: () => void) {
      if (complete) return;
      complete = true;
      signal?.removeEventListener("abort", cancel);
      scan.consumers--;
      if (!scan.consumers && !scan.settled) scan.controller.abort();
      callback();
    }
    const cancel = () => finish(() => reject(signal!.reason));
    signal?.addEventListener("abort", cancel, { once: true });
    scan.promise.then(
      (windows) => finish(() => resolve(windows)),
      (error) => finish(() => reject(error)),
    );
    if (signal?.aborted) cancel();
  });
}

export function createScanPool<T>() {
  const pending = new Map<string, BrowserScan<T>>();
  return function shareScan(
    key: string,
    signal: AbortSignal | undefined,
    load: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    signal?.throwIfAborted();
    const existing = pending.get(key);
    if (existing) return joinScan(existing, signal);

    const controller = new AbortController();
    const scan: BrowserScan<T> = {
      controller,
      promise: load(controller.signal),
      consumers: 0,
      settled: false,
    };
    pending.set(key, scan);
    const clear = () => {
      if (pending.get(key) === scan) pending.delete(key);
    };
    controller.signal.addEventListener("abort", clear, { once: true });
    const settled = () => {
      scan.settled = true;
      controller.signal.removeEventListener("abort", clear);
      clear();
    };
    void scan.promise.then(settled, settled);
    return joinScan(scan, signal);
  };
}
