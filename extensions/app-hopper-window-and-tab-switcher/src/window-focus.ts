import {
  AppGroup,
  AXWindow,
  Window,
  focusNativeWindowById,
  queryAXWindows,
  queryWindows,
  getRunningApplications,
  raiseAXWindow,
  requestApplicationWindow,
  sameWindow,
} from "./windows";

export interface FocusOperations {
  queryWindows: typeof queryWindows;
  queryAXWindows: (pid: number) => Promise<AXWindow[]>;
  focusNativeWindowById: (id: number, pid?: number) => Promise<void>;
  raiseAXWindow: (window: AXWindow) => Promise<void>;
  requestApplicationWindow: (app: AppGroup) => Promise<void>;
  getRunningApplications: typeof getRunningApplications;
}

const systemOperations: FocusOperations = {
  queryWindows,
  queryAXWindows,
  focusNativeWindowById,
  raiseAXWindow,
  requestApplicationWindow,
  getRunningApplications,
};

export async function focusNativeWindow(target: Window, ops = systemOperations): Promise<"focused" | "missing"> {
  if (target["has-ax-reference"] === false) {
    throw new Error("No Accessibility reference for this window. Refresh the list.");
  }

  try {
    // Native focus validates the live window/PID pair without scanning other applications.
    await ops.focusNativeWindowById(target.id, target.pid);
    return "focused";
  } catch (error) {
    // A closed window should disappear from the list; a query failure must
    // preserve the original focus error rather than treating it as closure.
    const latest = await ops.queryWindows(undefined, { pids: [target.pid] }).catch(() => null);
    if (latest && !latest.some((window) => sameWindow(window, target))) return "missing";
    throw error;
  }
}

/** Reopening is allowed only after a successful AX query reports zero windows. */
export async function activateApplication(
  app: AppGroup,
  ops = systemOperations,
): Promise<"focused" | "missing" | "multiple"> {
  if (app.windows.length === 0) {
    const running = await ops.getRunningApplications();
    const live = running.filter(
      (current) => app.pids.includes(current.pid) && (!app.bundlePath || current.bundlePath === app.bundlePath),
    );
    if (live.length === 0) return "missing";
    const windows = (await Promise.all(live.map((current) => ops.queryAXWindows(current.pid)))).flat();
    if (windows.length > 1) return "multiple";
    if (windows.length === 1) await ops.raiseAXWindow(windows[0]);
    else await ops.requestApplicationWindow(app);
    return "focused";
  }

  const target = app.windows.length === 1 ? app.windows[0] : undefined;
  if (target && target["has-ax-reference"] !== false) {
    try {
      await ops.focusNativeWindowById(target.id, target.pid);
      return "focused";
    } catch {
      // Continue with Accessibility without creating a duplicate app window.
    }
  }

  const pids = [...new Set(app.windows.map((window) => window.pid))];
  // With a single owner the Accessibility query does not depend on the recheck, so both run
  // together. Reopening still waits for both: the window must exist and have no AX windows.
  const ownerWindows = pids.length === 1 ? ops.queryAXWindows(pids[0]) : undefined;
  // Its failure only matters once the recheck confirms the window still exists.
  ownerWindows?.catch(() => {});
  const current = (await ops.queryWindows(undefined, { pids })).find((window) =>
    app.windows.some((original) => sameWindow(window, original)),
  );
  if (!current) return "missing";

  const accessibleWindows = await (ownerWindows ?? ops.queryAXWindows(current.pid));
  if (accessibleWindows.length > 1) return "multiple";
  if (accessibleWindows.length === 1) {
    await ops.raiseAXWindow(accessibleWindows[0]);
  } else {
    await ops.requestApplicationWindow(app);
  }
  return "focused";
}
