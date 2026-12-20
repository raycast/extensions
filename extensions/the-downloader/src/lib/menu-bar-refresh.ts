import fs from "node:fs";
import path from "node:path";
import { LaunchType, environment, launchCommand } from "@raycast/api";

// Menu Bar Downloads refreshes itself about every ten seconds. When another command starts, pauses, resumes or stops a
// download, or settles one that ended, it asks the menu bar to look again at once, so the item does not lag behind
// what the person just did. Nothing waits for it and nothing depends on it: on Windows there is no menu bar command,
// and on a Mac it may be off, never activated, or deactivated.

export const MENU_BAR_COMMAND = "menu-bar";
/** What a refresh launch passes as its context, so the menu bar can tell it from Raycast's own interval runs. */
export const REFRESH_CONTEXT = { menuBarRefresh: true } as const;
/** Two launches this close together are one: a batch of links queues many jobs within moments. */
export const REFRESH_GAP_MS = 1000;
/**
 * The menu bar command is taken as active while one of its own runs (Raycast's interval, or the person opening it) is
 * this recent. A launch from here could otherwise put the item into the menu bar of someone who never added it, or
 * who deactivated it; once nothing runs it, the mark goes stale and no command launches it any more.
 */
export const ACTIVE_FOR_MS = 2 * 60_000;
const ACTIVE_MARK = "menu-bar-active";

export type RefreshDeps = {
  platform: NodeJS.Platform;
  /** The entry point running this code, as `environment` has it. */
  current: () => { name?: string; type?: string; launchType?: string };
  /** How long ago the menu bar command last ran on its own; undefined when it never did. */
  activeAge: () => number | undefined;
  launch: () => Promise<void>;
  now: () => number;
  setTimer: (run: () => void, ms: number) => void;
};

/**
 * Whether this call may launch the menu bar. `self`: the menu bar after one of its own actions, while the person
 * has it open; its background runs never launch it (a run that launched itself would never stop).
 */
export function mayRefresh(deps: Pick<RefreshDeps, "platform" | "current" | "activeAge">, self: boolean): boolean {
  // "Menubar commands aren't available on Windows."
  if (deps.platform !== "darwin") return false;
  const current = deps.current();
  // A widget's settle is left out: whether a widget may launch a command is not documented.
  if (current.type !== undefined && current.type !== "command" && current.type !== "tool") return false;
  if (current.name === MENU_BAR_COMMAND) {
    if (!self || current.launchType !== LaunchType.UserInitiated) return false;
  } else if (self) {
    return false;
  }
  const age = deps.activeAge();
  return age !== undefined && age >= 0 && age <= ACTIVE_FOR_MS;
}

/**
 * A refresher: launches the menu bar in the background, at most once per REFRESH_GAP_MS (a call within the gap is
 * folded into one launch at its end), never two launches at once. Never throws. Exported for tests.
 */
export function createRefresher(deps: RefreshDeps): (o?: { self?: boolean }) => Promise<void> {
  let lastAt = -Infinity;
  let launching = false;
  let waiting = false;
  let pending = false;

  const fire = async (): Promise<void> => {
    launching = true;
    lastAt = deps.now();
    try {
      await deps.launch();
    } catch {
      /* the command is off, deactivated or not there: its next own run shows the downloads */
    } finally {
      launching = false;
    }
    if (pending) {
      pending = false;
      await schedule();
    }
  };

  // A call while a launch waits for its turn is folded into it; one while a launch is under way asks for one more
  // after it, since the downloads may have changed after that launch read them.
  const schedule = async (): Promise<void> => {
    if (waiting) return;
    if (launching) {
      pending = true;
      return;
    }
    const wait = lastAt + REFRESH_GAP_MS - deps.now();
    if (wait <= 0) return fire();
    waiting = true;
    deps.setTimer(() => {
      waiting = false;
      void fire();
    }, wait);
  };

  return async (o = {}) => {
    try {
      if (!mayRefresh(deps, o.self === true)) return;
      await schedule();
    } catch {
      /* never a reason for anything else to fail */
    }
  };
}

function activeMarkPath(): string | undefined {
  const support = environment?.supportPath;
  return typeof support === "string" ? path.join(support, ACTIVE_MARK) : undefined;
}

/** The menu bar's own runs (not those a refresh launched) say it is active. Never throws. */
export function markMenuBarActive(now: number = Date.now()): void {
  const file = activeMarkPath();
  if (!file) return;
  try {
    const when = new Date(now);
    try {
      fs.utimesSync(file, when, when);
    } catch {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, "", { mode: 0o600 });
    }
  } catch {
    /* other commands then leave the item to its own runs */
  }
}

function menuBarActiveAge(now: number): number | undefined {
  const file = activeMarkPath();
  if (!file) return undefined;
  try {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    return stat ? now - stat.mtimeMs : undefined;
  } catch {
    return undefined;
  }
}

const refresher = createRefresher({
  platform: process.platform,
  current: () => ({
    // `commandName` before Raycast had entry points.
    name: environment?.entryPointName ?? environment?.commandName,
    type: environment?.entryPointType,
    launchType: environment?.launchType,
  }),
  activeAge: () => menuBarActiveAge(Date.now()),
  launch: () => launchCommand({ name: MENU_BAR_COMMAND, type: LaunchType.Background, context: { ...REFRESH_CONTEXT } }),
  now: () => Date.now(),
  setTimer: (run, ms) => {
    const timer = setTimeout(run, ms);
    // A command that is done does not stay for a refresh: the menu bar's next own run catches up.
    (timer as { unref?: () => void }).unref?.();
  },
});

/**
 * Ask Menu Bar Downloads to look at the downloads again now. Never throws, and callers do not wait for it. A no-op on
 * Windows, in a widget, from the menu bar's own runs (but `self` after one of its own actions while it is open),
 * and while the menu bar command has not run on its own lately (off, deactivated, or never added).
 */
export function refreshMenuBar(o?: { self?: boolean }): Promise<void> {
  return refresher(o);
}
