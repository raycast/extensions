import { lstat, readdir } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { createVersionedStore, isRecord, type KeyValueStore, type VersionedSpec } from "../storage/versioned";
import { listTree } from "../sync/compare";
import { isWithin, resolveDestination, type StepRecord } from "./engine";
import { isDestructive, type Workflow } from "./types";

/**
 * Automations run a workflow on a folder from a background command that Raycast starts every few
 * minutes. That's polling, not a live folder watcher: a new file is picked up on the next check.
 *
 * - schedule: runs on the folder's files every N minutes (and its subfolders, for workflows that sync)
 * - watch: runs only on files that appeared (or changed) since the last check
 */
export interface Automation {
  workflowId: string;
  kind: "schedule" | "watch";
  folder: string;
  /** For schedules: minutes between runs (at least 15). */
  everyMinutes: number;
  enabled: boolean;
  /** Needed for workflows with steps that move files to the Trash. */
  approved: boolean;
}

export interface AutomationState {
  lastRun?: number;
  lastCheck?: number;
  /** For watch: file name → modification time at the last check. */
  seen?: Record<string, number>;
  lastResult?: string;
}

export const MIN_EVERY_MINUTES = 15;
/** Files still being written (downloads, copies) are left for the next check. */
export const SETTLE_MS = 30_000;
const PARTIAL = /\.(crdownload|part|partial|download|tmp)$|^\.|^~\$/i;

function validateAutomation(v: unknown): Automation | undefined {
  if (!isRecord(v) || typeof v.workflowId !== "string" || typeof v.folder !== "string" || !v.folder.startsWith("/"))
    return undefined;
  return {
    workflowId: v.workflowId,
    kind: v.kind === "watch" ? "watch" : "schedule",
    folder: v.folder,
    everyMinutes:
      typeof v.everyMinutes === "number" && v.everyMinutes >= MIN_EVERY_MINUTES
        ? Math.min(7 * 24 * 60, Math.round(v.everyMinutes))
        : 60,
    enabled: v.enabled !== false,
    approved: v.approved === true,
  };
}

export const automationsSpec: VersionedSpec<Automation[]> = {
  key: "automations",
  version: 1,
  fallback: () => [],
  validate: (d) =>
    Array.isArray(d)
      ? d
          .map(validateAutomation)
          .filter((a): a is Automation => Boolean(a))
          .slice(0, 30)
      : undefined,
};

export const automationStateSpec: VersionedSpec<Record<string, AutomationState>> = {
  key: "automation-state",
  version: 1,
  fallback: () => ({}),
  validate: (d) => (isRecord(d) ? (d as Record<string, AutomationState>) : undefined),
};

export function createAutomationStore(storage: KeyValueStore) {
  return createVersionedStore(storage, automationsSpec);
}

export function createAutomationStateStore(storage: KeyValueStore) {
  return createVersionedStore(storage, automationStateSpec);
}

/** Why an automation won't run, or undefined when it may. */
export function blockedReason(a: Automation, workflow: Workflow | undefined): string | undefined {
  if (!workflow) return "The workflow was deleted";
  if (!a.enabled) return "Paused";
  if (workflow.steps.length === 0) return "The workflow has no steps";
  if (workflow.inputs.some((i) => !i.defaultValue)) return "The workflow asks for inputs without defaults";
  if (workflow.steps.some((s) => s.type === "createFile" && s.from === "clipboard"))
    return "It saves the clipboard, which only works when you run it yourself";
  if (workflow.steps.some(isDestructive) && !a.approved)
    return "It moves files to the Trash and wasn't approved for automatic runs";
  return undefined;
}

export function isDue(a: Automation, state: AutomationState | undefined, now: number): boolean {
  if (a.kind === "watch") return true;
  return state?.lastRun === undefined || now - state.lastRun >= a.everyMinutes * 60_000;
}

export interface FolderSnapshot {
  [name: string]: number;
}

/** Whether an automation hands the workflow the folder's subfolders too: only Sync works on folders. */
export function takesSubfolders(workflow: Workflow): boolean {
  return workflow.steps.some((s) => s.type === "sync");
}

/** Where a workflow's Sync steps write, so an automation never syncs a backup into itself. */
export function syncDestinations(workflow: Workflow, inputs: Record<string, string>, now = new Date()): string[] {
  return workflow.steps.flatMap((s) => (s.type === "sync" ? [resolveDestination(s.destination, inputs, now)] : []));
}

/**
 * When anything in a folder last changed. A folder's own time only covers what's directly inside it, so an
 * edit deeper down needs the newest time in the whole tree. Times in the future would hide later edits, so
 * they don't count.
 */
async function newestIn(folder: string, own: number): Promise<number> {
  const now = Date.now();
  let newest = own;
  const { items } = await listTree(folder);
  for (const i of items.values()) if (i.mtimeMs > newest && i.mtimeMs <= now) newest = i.mtimeMs;
  return newest;
}

/**
 * The folder's visible files and their modification times (top level only). With `subfolders`, its visible
 * subfolders too, except ones that hold, or are inside, a folder in `exclude`.
 */
export async function snapshotFolder(
  folder: string,
  options: { subfolders?: boolean; exclude?: readonly string[] } = {},
): Promise<FolderSnapshot> {
  const out: FolderSnapshot = {};
  for (const name of await readdir(folder)) {
    if (PARTIAL.test(name)) continue;
    // lstat, the way FileKit records its own changes: symbolic links are left out, so their times can't
    // disagree with what was recorded and make a renamed link look new on every check.
    const s = await lstat(join(folder, name)).catch(() => undefined);
    if (s?.isFile()) out[name] = s.mtimeMs;
    else if (s?.isDirectory() && options.subfolders) {
      const path = join(folder, name);
      if (options.exclude?.some((d) => isWithin(d, path) || isWithin(path, d))) continue;
      out[name] = await newestIn(path, s.mtimeMs);
    }
  }
  return out;
}

/**
 * What a run changed in the folder, for `seenAfterRun`. Files keep the time recorded when their change
 * finished. A change to or inside a subfolder counts as the subfolder's time after the run: otherwise a
 * file the workflow wrote in there would start it again on every check.
 */
export function touchedByRun(
  folder: string,
  records: readonly StepRecord[],
  after: FolderSnapshot,
): Map<string, number> {
  const touched = new Map<string, number>();
  for (const item of records.flatMap((r) => r.items)) {
    if (dirname(item.path) === folder && !item.fingerprint.isDirectory) {
      touched.set(basename(item.path), item.fingerprint.mtimeMs);
    } else if (item.path !== folder && isWithin(item.path, folder)) {
      const top = relative(folder, item.path).split("/")[0];
      if (after[top] !== undefined) touched.set(top, after[top]);
    }
  }
  return touched;
}

/**
 * Files to run on for a watch: new or changed since `seen`, and settled (not modified in the last 30 s).
 * The first check only records what's there, so existing files aren't processed.
 */
export function newFiles(
  current: FolderSnapshot,
  seen: FolderSnapshot | undefined,
  now: number,
): { names: string[]; nextSeen: FolderSnapshot } {
  if (!seen) return { names: [], nextSeen: current };
  const names: string[] = [];
  const nextSeen: FolderSnapshot = { ...current };
  for (const [name, mtime] of Object.entries(current)) {
    if (seen[name] === mtime) continue;
    if (now - mtime < SETTLE_MS) {
      // Not settled: don't remember it yet, so it's picked up next time.
      if (seen[name] === undefined) delete nextSeen[name];
      else nextSeen[name] = seen[name];
      continue;
    }
    names.push(name);
  }
  return { names: names.sort(), nextSeen };
}

/**
 * What to remember after a run, so the workflow's own results don't trigger it again.
 * - Files the workflow created or changed are remembered at the time FileKit recorded for them when the
 *   change finished (`touched`), so a later edit by another app still counts as new.
 * - Inputs it left alone keep the time they had when the run picked them up (already in `seen`), so an
 *   edit saved while the workflow ran is picked up next time.
 * - Files that arrived from elsewhere during the run are left out, so the next check picks them up.
 * Names no longer in the folder are dropped.
 */
export function seenAfterRun(
  seen: FolderSnapshot,
  touched: ReadonlyMap<string, number>,
  after: FolderSnapshot,
): FolderSnapshot {
  const next: FolderSnapshot = {};
  for (const name of Object.keys(after)) {
    const mtime = touched.get(name) ?? seen[name];
    if (mtime !== undefined) next[name] = mtime;
  }
  return next;
}

export function describeAutomation(a: Automation): string {
  return a.kind === "watch"
    ? `New files in ${a.folder.split("/").pop()}`
    : `Every ${a.everyMinutes >= 60 && a.everyMinutes % 60 === 0 ? `${a.everyMinutes / 60} h` : `${a.everyMinutes} min`} on ${a.folder.split("/").pop()}`;
}

/** Where the background runner notes when it last ran, so FileKit can tell whether it's turned on. */
export const HEARTBEAT_KEY = "automations-heartbeat";

/**
 * Whether Raycast has been running “Run FileKit Automations” in the background recently. Raycast offers
 * no way to ask if a command is turned on, so the runner leaves a timestamp each time it runs.
 */
export async function backgroundRunsActive(storage: KeyValueStore, now = Date.now()): Promise<boolean> {
  const last = Number(await storage.getItem(HEARTBEAT_KEY));
  return Number.isFinite(last) && last > 0 && now - last < 25 * 60 * 1000;
}

export async function noteBackgroundRun(storage: KeyValueStore, now = Date.now()): Promise<void> {
  await storage.setItem(HEARTBEAT_KEY, String(now));
}
