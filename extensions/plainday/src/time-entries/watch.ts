// What keeps the Timer widget's card current while it shows: a watch on the daily notes' folder, and a
// tick for the time. Each returns what stops it. No Raycast APIs in this file.
import fs from "node:fs";

// Calls `tick` as each second of the clock begins. Every wait is set from the clock, so it can't drift.
export function everySecond(tick: () => void): () => void {
  let timer: NodeJS.Timeout;
  const wait = () => {
    timer = setTimeout(
      () => {
        wait();
        tick();
      },
      1005 - (Date.now() % 1000), // just past the second, so a timer that fires early can't tick twice
    );
  };
  wait();
  return () => clearTimeout(timer);
}

// Calls `changed` once a burst of changes in `folder` has settled for `delay` ms. Returns what stops it.
export function watchFolder(folder: string, changed: () => void, delay = 500): () => void {
  let timer: NodeJS.Timeout | undefined;
  let watcher: fs.FSWatcher;
  const stop = () => {
    clearTimeout(timer);
    watcher.close();
  };
  try {
    watcher = fs.watch(folder, () => {
      clearTimeout(timer);
      timer = setTimeout(changed, delay);
    });
  } catch {
    // No such folder: the card still reads again the next time it shows
    return () => {};
  }
  watcher.on("error", stop);
  return stop;
}
