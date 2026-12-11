// The notes and tags as the commands see them: what is on disk right now, the one way to change
// them, and a way to hear when another command, the background sync or Raycast AI changes them.
import fs from "node:fs";
import { createSession } from "../storage/session";
import { readStore } from "../storage/store";
import type { StoreSnapshot } from "../storage/store";
import { dataPaths, workspace } from "./config";

let snapshot: StoreSnapshot | undefined;
const listeners = new Set<() => void>();
let watcher: fs.FSWatcher | undefined;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;

const REFRESH_DELAY = 100;

/** The notes and tags as last read. The same object is returned until the files change. */
export const getStore = (): StoreSnapshot => (snapshot ??= readStore(dataPaths()));

/** Reads the files again and tells every open view if they changed. */
export const refreshStore = (): StoreSnapshot => {
  const next = readStore(dataPaths());
  if (!snapshot || next.signature !== snapshot.signature || next.status !== snapshot.status) {
    snapshot = next;
    for (const listener of [...listeners]) {
      listener();
    }
  }
  return snapshot;
};

// One save touches several files in a row; they are read again once things are quiet
const refreshSoon = (): void => {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
  }
  refreshTimer = setTimeout(() => {
    refreshTimer = undefined;
    if (listeners.size > 0) {
      refreshStore();
    }
  }, REFRESH_DELAY);
};

const stopWatching = (): void => {
  watcher?.close();
  watcher = undefined;
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = undefined;
  }
};

const startWatching = (): void => {
  try {
    const { dir } = dataPaths();
    fs.mkdirSync(dir, { recursive: true });
    watcher = fs.watch(dir, { persistent: false }, refreshSoon);
    // Without a watcher a view still shows its own changes, just not those of other commands
    watcher.on("error", stopWatching);
  } catch {
    watcher = undefined;
  }
};

/** Calls `listener` whenever the notes or tags change, until the returned function is called. */
export const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  if (!watcher) {
    startWatching();
  }
  // Catches a change made between the first read and now
  refreshSoon();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopWatching();
    }
  };
};

const session = createSession({ workspace, onChange: refreshStore });

/** Saves a change to the notes and tags, or throws. The Markdown files follow: see `Change.folder`. */
export const change = session.change;

/** Writes every note whose Markdown file is missing or behind. */
export const catchUp = session.catchUp;

/** Two-way sync with the Auto Save folder. */
export const syncNow = session.sync;

/** Resolves when nothing is left to do in the folder. */
export const settle = session.settle;
