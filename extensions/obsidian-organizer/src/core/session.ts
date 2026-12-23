import { watch } from "node:fs";
import { parseNote, type Task } from "./markdown.ts";
import {
  notePath,
  readSettings,
  readSource,
  scan,
  settingsPath,
  vaultRoot,
} from "./vault.ts";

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
) {
  const config = await readSettings(root);
  const notes = new Map<string, Task[]>();
  const failed = new Set<string>();
  let cursor = 0;
  async function worker() {
    while (cursor < paths.length) {
      signal?.throwIfAborted();
      const path = paths[cursor++];
      try {
        const source = await readSource(root, path);
        notes.set(path, parseNote(path, source.version, source.text, config));
      } catch {
        failed.add(path);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(paths.length, 12) }, worker));
  return { notes, failed, unsafe: config.unsafe };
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
  const pending = new Set<string>();
  let full = false;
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
        if (event === "rename" || !path || path === settingsPath) schedule();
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
      const rebuild = full;
      const paths = [...pending];
      pending.clear();
      full = false;
      try {
        const current = await vaultRoot(folder);
        if (root && current !== root) throw new Error("Vault moved.");
        root = current;
        observe();
        const tree = rebuild ? await scan(root, signal) : { paths, skipped };
        const result = await loadNotes(root, tree.paths, signal);
        if (signal.aborted) return;
        if (rebuild) {
          notes = result.notes;
          failed = result.failed;
          skipped = tree.skipped;
        } else {
          for (const path of paths) {
            notes.delete(path);
            failed.delete(path);
            if (result.failed.has(path)) failed.add(path);
            else notes.set(path, result.notes.get(path)!);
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
            () => void refresh(),
            watcher ? options.reconcileMs : Math.min(900, options.reconcileMs),
          );
      });
    }
    return active;
  }
  function refresh() {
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
      failed.clear();
      pending.clear();
    },
  };
}
