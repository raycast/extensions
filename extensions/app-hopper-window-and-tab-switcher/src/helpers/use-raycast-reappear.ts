import { environment } from "@raycast/api";
import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import { useEffect, useRef } from "react";
import { getNativeExecutable, nativeHelperArguments } from "./swift-package";

const listeners = new Set<() => void>();
let watcher: ChildProcess | undefined;

const retryDelays = [250, 1000, 4000];
let failures = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
let starting = false;

function scheduleRetry() {
  if (!listeners.size || retry || failures >= retryDelays.length) return;
  retry = setTimeout(() => {
    retry = undefined;
    void startWatcher();
  }, retryDelays[failures++]);
}

// The command and its mounted drill-down views share one native observer.
async function startWatcher() {
  if (starting || watcher || retry || !listeners.size) return;
  starting = true;
  try {
    const binary = await getNativeExecutable();
    if (!listeners.size) return;
    const child = spawn(binary, nativeHelperArguments("macos-visibility", []), { stdio: ["pipe", "pipe", "ignore"] });
    watcher = child;
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      if (child !== watcher || line !== "shown") return;
      failures = 0;
      for (const listener of listeners) listener();
    });
    const cleanup = () => {
      lines.close();
      if (watcher !== child) return;
      watcher = undefined;
      scheduleRetry();
    };
    child.once("error", cleanup);
    child.once("exit", cleanup);
  } catch {
    scheduleRetry();
  } finally {
    starting = false;
  }
}

/** Refresh only on a new Raycast panel. Mounting already starts its own discovery. */
export function useRaycastReappear(refresh: () => void, enabled = true) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    if (!enabled || !environment?.supportPath) return;
    const listener = () => latest.current();
    listeners.add(listener);
    void startWatcher();
    return () => {
      listeners.delete(listener);
      if (!listeners.size) {
        clearTimeout(retry);
        retry = undefined;
        failures = 0;
        const child = watcher;
        watcher = undefined;
        child?.kill();
      }
    };
  }, [enabled]);
}
