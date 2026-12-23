import { watch, type Stats } from "node:fs";
import { lstat } from "node:fs/promises";
import { parseNote, type Task } from "./markdown.ts";
import {
  checkedPath,
  notePath,
  readSettings,
  readSource,
  scan,
  settingsPath,
  type Settings,
  vaultRoot,
} from "./vault.ts";

// This stamp is only a hint for periodic reads. Saves always verify file
// contents and the selected occurrence against the original snapshot.
function stamp(stat: Stats) {
  return [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(":");
}

type Cache = {
  notes: Map<string, Task[]>;
  stamps: Map<string, string>;
};

export type Snapshot = {
  root: string;
  tasks: Task[];
  skipped: number;
  offline: boolean;
  watching: boolean;
  unsafe: boolean;
};
export async function loadNotes(
  root: string,
  paths: string[],
  signal?: AbortSignal,
  options?: { config: Settings; reuse?: Cache },
) {
  const config = options?.config ?? (await readSettings(root));
  const reuse = options?.reuse;
  const notes = new Map<string, Task[]>();
  const stamps = new Map<string, string>();
  const failed = new Set<string>();
  let cursor = 0;
  async function worker() {
    while (cursor < paths.length) {
      signal?.throwIfAborted();
      const path = paths[cursor++];
      try {
        const cached = reuse?.notes.get(path);
        const previous = reuse?.stamps.get(path);
        if (cached && previous) {
          const stat = await lstat(await checkedPath(root, path));
          if (stat.isFile() && stamp(stat) === previous) {
            notes.set(path, cached);
            stamps.set(path, previous);
            continue;
          }
        }
        const source = await readSource(root, path);
        notes.set(path, parseNote(path, source.version, source.text, config));
        stamps.set(path, stamp(source.stat));
      } catch {
        failed.add(path);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(paths.length, 12) }, worker));
  return { notes, stamps, failed, unsafe: config.unsafe };
}

export function startSession(
  folder: string,
  notify: (s: Snapshot) => void,
  options = { watch: true, reconcileMs: 15000 },
) {
  const controller = new AbortController();
  const { signal } = controller;
  let watcher: ReturnType<typeof watch> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let periodic: ReturnType<typeof setTimeout> | undefined;
  let root = "",
    skipped = 0;
  let notes = new Map<string, Task[]>(),
    failed = new Set<string>();
  let stamps = new Map<string, string>();
  let revision: string | undefined;
  const pending = new Set<string>();
  let full = false;
  let forceRead = false;
  let active: Promise<void> | undefined;

  function schedule(path?: string) {
    if (signal.aborted) return;
    if (path && notePath(path)) pending.add(path);
    else full = true;
    if (!timer)
      timer = setTimeout(() => {
        timer = undefined;
        void run();
      }, 120);
  }
  function observe() {
    if (!options.watch || watcher || signal.aborted) return;
    try {
      watcher = watch(root, { recursive: true }, (event, path) => {
        if (path?.startsWith(".") && path !== settingsPath) return;
        if (event === "rename" && path && notePath(path)) {
          full = true;
          schedule(path);
        } else if (event === "rename" || !path || path === settingsPath)
          schedule();
        else if (notePath(path)) schedule(path);
      });
      watcher.on("error", () => {
        watcher?.close();
        watcher = undefined;
        schedule();
      });
    } catch {
      watcher = undefined;
    }
  }
  async function drain() {
    while (!signal.aborted && (pending.size || full)) {
      const force = forceRead;
      const rescan = full;
      const paths = [...pending];
      pending.clear();
      full = false;
      forceRead = false;
      try {
        const current = await vaultRoot(folder);
        if (root && current !== root) throw new Error("Vault moved.");
        root = current;
        observe();
        const config = await readSettings(root);
        const changedSettings = revision !== config.revision;
        const rebuild = rescan || changedSettings;
        // A watcher event wins even if a filesystem reports coarse timestamps.
        for (const path of paths) stamps.delete(path);
        const tree = rebuild ? await scan(root, signal) : { paths, skipped };
        const result = await loadNotes(root, tree.paths, signal, {
          config,
          reuse:
            rebuild && !force && !changedSettings
              ? { notes, stamps }
              : undefined,
        });
        if (signal.aborted) return;
        revision = config.revision;
        if (rebuild) {
          notes = result.notes;
          stamps = result.stamps;
          failed = result.failed;
          skipped = tree.skipped;
        } else {
          for (const path of paths) {
            notes.delete(path);
            failed.delete(path);
            if (result.failed.has(path)) failed.add(path);
            else {
              notes.set(path, result.notes.get(path)!);
              stamps.set(path, result.stamps.get(path)!);
            }
          }
        }
        notify({
          root,
          tasks: [...notes.values()].flat(),
          skipped: skipped + failed.size,
          offline: false,
          watching: !!watcher,
          unsafe: result.unsafe,
        });
      } catch {
        if (signal.aborted) return;
        watcher?.close();
        watcher = undefined;
        notes.clear();
        stamps.clear();
        revision = undefined;
        failed.clear();
        notify({
          root: "",
          tasks: [],
          skipped: 0,
          offline: true,
          watching: false,
          unsafe: true,
        });
      }
    }
  }
  function run(): Promise<void> {
    if (!active) {
      clearTimeout(periodic);
      active = drain().finally(() => {
        active = undefined;
        if (!signal.aborted)
          periodic = setTimeout(
            () => {
              full = true;
              void run();
            },
            watcher ? options.reconcileMs : Math.min(900, options.reconcileMs),
          );
      });
    }
    return active;
  }
  function refresh() {
    forceRead = true;
    full = true;
    return run();
  }
  const ready = refresh();
  return {
    ready,
    refresh,
    close() {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(periodic);
      watcher?.close();
      notes.clear();
      stamps.clear();
      failed.clear();
      pending.clear();
    },
  };
}
