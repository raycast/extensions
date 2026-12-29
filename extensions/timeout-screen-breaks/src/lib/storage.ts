import { environment } from "@raycast/api";
import fs from "node:fs";
import path from "node:path";
import { BreakScreenStyle, DEFAULT_STYLE } from "./break-screen";
import { BreakResult, RuntimeState, Timeout } from "./types";

/*
 * Everything is stored as JSON files in the extension's support folder. Plain files (instead of LocalStorage)
 * let the break overlay, which runs as a separate osascript process, report back what the user did, and let
 * the background scheduler, the menu bar and the UI coordinate through one simple file lock.
 */

const dataDir = () => environment.supportPath;
const timeoutsFile = () => path.join(dataDir(), "timeouts.json");
const stateFile = () => path.join(dataDir(), "state.json");
const styleFile = () => path.join(dataDir(), "break-screen.json");
const lockDir = () => path.join(dataDir(), "state.lock");
export const resultsDir = () => path.join(dataDir(), "results");

function ensureDirs() {
  fs.mkdirSync(resultsDir(), { recursive: true });
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file: string, data: unknown) {
  ensureDirs();
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

export function loadTimeouts(): Timeout[] {
  return readJson<Timeout[]>(timeoutsFile(), []);
}

export function saveTimeouts(timeouts: Timeout[]) {
  writeJsonAtomic(timeoutsFile(), timeouts);
}

export function loadBreakScreenStyle(): BreakScreenStyle {
  return { ...DEFAULT_STYLE, ...readJson<Partial<BreakScreenStyle>>(styleFile(), {}) };
}

export function saveBreakScreenStyle(style: BreakScreenStyle) {
  writeJsonAtomic(styleFile(), style);
}

export function loadState(): RuntimeState {
  const state = readJson<RuntimeState>(stateFile(), { timeouts: {} });
  if (!state.timeouts) state.timeouts = {};
  return state;
}

export function saveState(state: RuntimeState) {
  writeJsonAtomic(stateFile(), state);
}

/** Reads and removes all result files the overlay left behind. */
export function takeBreakResults(): BreakResult[] {
  ensureDirs();
  const results: BreakResult[] = [];
  for (const name of fs.readdirSync(resultsDir())) {
    if (!name.endsWith(".json")) continue;
    const file = path.join(resultsDir(), name);
    const result = readJson<BreakResult | null>(file, null);
    if (result && result.breakId) results.push(result);
    try {
      fs.unlinkSync(file);
    } catch {
      // Already removed by another process.
    }
  }
  return results;
}

const LOCK_STALE_MS = 15_000;
const LOCK_WAIT_MS = 5_000;

function tryAcquireLock(): boolean {
  ensureDirs();
  try {
    fs.mkdirSync(lockDir());
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    try {
      const age = Date.now() - fs.statSync(lockDir()).mtimeMs;
      if (age > LOCK_STALE_MS) {
        fs.rmSync(lockDir(), { recursive: true, force: true });
        fs.mkdirSync(lockDir());
        return true;
      }
    } catch {
      // Someone else grabbed or released it meanwhile; retry.
    }
    return false;
  }
}

/**
 * Runs `fn` while holding a cross-process lock, so that the scheduler, the menu bar and the UI never
 * overwrite each other's changes to timeouts or state.
 */
export async function withLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const deadline = Date.now() + LOCK_WAIT_MS;
  let acquired = tryAcquireLock();
  while (!acquired && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    acquired = tryAcquireLock();
  }
  // Never touch the files unprotected: the caller retries (the scheduler on its next run) or reports the error.
  if (!acquired) throw new Error("Could not acquire the timeout state lock");
  try {
    return await fn();
  } finally {
    fs.rmSync(lockDir(), { recursive: true, force: true });
  }
}
