import type { Window } from "../windows";
import { parseBrowserProcess, sameBrowserProcess } from "./browser-process";
import { reconcileFirefoxWindows } from "./firefox-reconciliation";
import type { GeckoBrowserId } from "./gecko-config";
import type { BrowserTab, BrowserWindow } from "./types";

export interface FirefoxAXSnapshot {
  windows: BrowserWindow[];
  spaceTabs: Map<string, BrowserTab[]>;
}

interface FirefoxObservation {
  browserId: GeckoBrowserId;
  signal?: AbortSignal;
  profiles: Promise<BrowserWindow[] | null>;
  nativeWindows: Window[] | Promise<Window[]>;
  scopeProfiles: (profiles: BrowserWindow[] | null, native: Window[]) => Promise<BrowserWindow[] | null>;
  readAX: (native: Window[]) => Promise<FirefoxAXSnapshot>;
  readStatus: (session: string) => Promise<unknown>;
}

async function verifyFocusIdentity(
  windows: BrowserWindow[],
  readStatus: FirefoxObservation["readStatus"],
  signal?: AbortSignal,
) {
  const sessions = new Set(
    windows.filter((window) => window.isLastFocused && window.browserProcess).map((window) => window.id.split(":")[0]),
  );
  const verifiedIds = new Set<string>();
  await Promise.all(
    [...sessions].map(async (session) => {
      try {
        const state = (await readStatus(session)) as {
          lastFocusedWindowId?: number;
          focusRevision?: number;
          browserProcess?: BrowserWindow["browserProcess"];
        };
        if (!Number.isSafeInteger(state?.lastFocusedWindowId)) return;
        const id = `${session}:${state.lastFocusedWindowId}`;
        const window = windows.find((candidate) => candidate.id === id && candidate.isLastFocused);
        if (
          window &&
          window.focusRevision !== undefined &&
          window.focusRevision === state.focusRevision &&
          sameBrowserProcess(window.browserProcess, parseBrowserProcess(state.browserProcess))
        )
          verifiedIds.add(id);
      } catch {
        signal?.throwIfAborted();
      }
    }),
  );
  signal?.throwIfAborted();
  return verifiedIds;
}

function hasFocusConflict(companion: BrowserWindow[], ax: BrowserWindow[], paired: BrowserWindow[]) {
  if (!companion.length || paired.length <= companion.length) return false;
  const focused = ax.find((window) => window.isLastFocused);
  return (
    focused &&
    companion.some(
      (window) => window.isLastFocused && sameBrowserProcess(window.browserProcess, focused.browserProcess),
    )
  );
}

/** Focus can only identify a window when list and status bracket the same AX scan. */
export async function observeFirefoxWindows(observation: FirefoxObservation): Promise<BrowserWindow[]> {
  const { browserId, signal, profiles, scopeProfiles, readAX, readStatus } = observation;

  async function scan(native: Window[]) {
    signal?.throwIfAborted();
    try {
      return await readAX(native);
    } catch (error) {
      signal?.throwIfAborted();
      if (!(await profiles)) throw error;
      return undefined;
    }
  }

  async function firstScan() {
    const native = await observation.nativeWindows;
    // Zen's companion may only see the current Space, even in a single window.
    const bracketed = native.length > 1 || (browserId === "zen" && native.length === 1);
    if (bracketed || !native.length) {
      const connected = await profiles;
      if (!native.length && connected) return { native, bracketed };
    }
    return { native, bracketed, ax: await scan(native) };
  }

  const [listed, { native, bracketed, ax }] = await Promise.all([profiles, firstScan()]);
  signal?.throwIfAborted();
  const companion = (await scopeProfiles(listed, native)) ?? [];
  signal?.throwIfAborted();
  const windows =
    ax?.windows ??
    native.map(({ id, title, space }) => ({
      id: String(id),
      title,
      space,
      tabs: [],
      tabListUnavailable: true,
    }));

  async function matchWithFocus(list: BrowserWindow[], snapshot: FirefoxAXSnapshot) {
    const verifiedFocus = await verifyFocusIdentity(list, readStatus, signal);
    return reconcileFirefoxWindows(list, snapshot.windows, native.length, browserId, {
      verifiedFocus,
      spaceTabs: snapshot.spaceTabs,
    });
  }

  if (bracketed && ax) return matchWithFocus(companion, ax);

  // Single-window Firefox starts AX alongside list. Retry in order only if
  // content disagrees and the same process could confirm the focused window.
  const paired = reconcileFirefoxWindows(companion, windows, native.length, browserId, { spaceTabs: ax?.spaceTabs });
  if (browserId === "firefox" && native.length === 1 && hasFocusConflict(companion, windows, paired)) {
    const retry = await scan(native);
    if (retry?.windows.length) return matchWithFocus(companion, retry);
  }
  return paired;
}
