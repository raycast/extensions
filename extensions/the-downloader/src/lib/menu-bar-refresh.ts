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
 * this recent: four of its 10-second intervals, so a run Raycast is late with does not count it out. A launch from here
 * could otherwise put the item back into the menu bar of someone who just deactivated it (a launch activates it);
 * once nothing runs it, the mark goes stale within this time and no command launches it any more.
 */
export const OWN_RUN_RECENT_MS = 40_000;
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
  return age !== undefined && age >= 0 && age <= OWN_RUN_RECENT_MS;
}

/** How long a command on its way out waits for its last refresh to be launched (see `flushMenuBarRefresh`). */
export const FLUSH_MAX_MS = 2000;

export type Refresher = ((o?: { self?: boolean }) => Promise<void>) & {
  /** Launch a refresh still waiting for its turn now, and wait for every launch under way; at most `maxMs`. */
  flush: (maxMs?: number) => Promise<void>;
};

/**
 * A refresher: launches the menu bar in the background, never two launches at once. The first call launches at once
 * (when none was launched within REFRESH_GAP_MS); calls within the gap are folded into one more launch at its end,
 * which `flush` launches at once for a command about to end: the last change is the one the item must show, and a
 * timer would be dropped with the command. Never throws. Exported for tests.
 */
export function createRefresher(deps: RefreshDeps): Refresher {
  let lastAt = -Infinity;
  let launching = false;
  let pending = false;
  /** The trailing launch waiting for its turn: its timer's token, so a timer `flush` overtook does nothing. */
  let waiting: number | undefined;
  let tokens = 0;
  const underWay = new Set<Promise<void>>();

  const launchOnce = async (): Promise<void> => {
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

  const fire = (): Promise<void> => {
    const run = launchOnce();
    underWay.add(run);
    void run.finally(() => underWay.delete(run));
    return run;
  };

  // A call while a launch waits for its turn is folded into it; one while a launch is under way asks for one more
  // after it, since the downloads may have changed after that launch read them.
  const schedule = async (): Promise<void> => {
    if (waiting !== undefined) return;
    if (launching) {
      pending = true;
      return;
    }
    const wait = lastAt + REFRESH_GAP_MS - deps.now();
    if (wait <= 0) return fire();
    const token = ++tokens;
    waiting = token;
    deps.setTimer(() => {
      if (waiting !== token) return;
      waiting = undefined;
      void fire();
    }, wait);
  };

  const flush = async (maxMs: number = FLUSH_MAX_MS): Promise<void> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const drain = async () => {
      // A launch under way may ask for one more after it: looked at again until nothing launches or waits.
      for (let round = 0; round < 3; round++) {
        if (waiting !== undefined && !launching) {
          waiting = undefined;
          void fire();
        }
        if (underWay.size === 0 && waiting === undefined) return;
        await Promise.all([...underWay]);
      }
    };
    try {
      await Promise.race([
        drain(),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, maxMs);
        }),
      ]);
    } catch {
      /* never a reason for a command to fail */
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const refresh = async (o: { self?: boolean } = {}) => {
    try {
      if (!mayRefresh(deps, o.self === true)) return;
      await schedule();
    } catch {
      /* never a reason for anything else to fail */
    }
  };
  return Object.assign(refresh, { flush });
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
 * Ask Menu Bar Downloads to look at the downloads again now. Never throws; it resolves once a launch due now is made,
 * and most callers do not wait for it (see `flushMenuBarRefresh` for one about to end). A no-op on
 * Windows, in a widget, from the menu bar's own runs (but `self` after one of its own actions while it is open),
 * and while the menu bar command has not run on its own lately (off, deactivated, or never added).
 */
export function refreshMenuBar(o?: { self?: boolean }): Promise<void> {
  return refresher(o);
}

/**
 * For a command about to end (Fast Download, the AI tools): launch the refresh still waiting for its turn now, and
 * wait for it, at most FLUSH_MAX_MS. The end of a short download often comes within a second of its start, and that
 * last refresh would otherwise be dropped with the command, leaving the item showing the download as running until
 * the menu bar's next own run. Never throws; nothing to wait for (the usual case) resolves at once.
 */
export function flushMenuBarRefresh(): Promise<void> {
  return refresher.flush();
}
