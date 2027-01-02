import { useState } from "react";

/** Runs one thing at a time, and ignores what is asked meanwhile. */
export function createOneAtATime() {
  let isRunning = false;
  return async function runOnce(run: () => Promise<void>): Promise<void> {
    if (isRunning) {
      return;
    }
    isRunning = true;
    try {
      await run();
    } finally {
      isRunning = false;
    }
  };
}

/** Pressing the shortcut again during a long upload must not send the post twice. */
export function useOneAtATime() {
  const [runOnce] = useState(createOneAtATime);
  return runOnce;
}
