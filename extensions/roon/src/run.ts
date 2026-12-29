import { environment, launchCommand, LaunchType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { connectRoon, type Roon } from "./roon";
import { loadRecent, loadZone, saveLast, saveRecent, saveZone, store, turn } from "./store";
import { noZone, pickZone, recentZone, savedZone, type Zone } from "./view";

export async function withRoon<T>(task: (roon: Roon) => Promise<T>): Promise<T> {
  let disconnect: (() => void) | undefined;
  let timeout: NodeJS.Timeout | undefined;
  try {
    const roon = await new Promise<Roon>((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error("Not connected. Run Connect to Roon first.")), 8000);
      const onChange = (next: Roon | undefined) => {
        if (!next) return;
        // Shown by a widget or menu bar player that is waiting for this command to finish.
        saveLast({ zones: next.zones, at: Date.now() });
        resolve(next);
      };
      connectRoon({ store, turn, onChange }).then((stop) => (disconnect = stop), reject);
    });
    return await task(roon);
  } finally {
    clearTimeout(timeout);
    disconnect?.();
  }
}

// Shows a change in the menu bar at once. Raycast refuses this while the menu bar player is turned off, which is fine.
// Roon reports a new track a moment after it has accepted the command, so the refresh waits for that.
export const refreshMenuBar = () =>
  launchCommand({ name: "menu-bar", type: LaunchType.Background, context: { isAfterChange: true } }).catch(
    () => undefined,
  );

// Raycast refuses to open a command that the user has turned off.
export const open = (name: string) => launchCommand({ name, type: LaunchType.UserInitiated }).catch(showFailure);

// Runs a command on the current zone and reports the result it returns.
export async function runOnZone(task: (roon: Roon, zone: Zone) => Promise<string>) {
  try {
    const message = await withRoon(async (roon) => {
      const [chosen, recent] = await Promise.all([loadZone(), loadRecent()]);
      const zone = pickZone(roon.zones, chosen, recent);
      if (!zone) throw new Error(noZone(roon.zones, chosen));
      await saveRecent(recentZone(zone, roon.zones));
      // Earlier versions saved the name alone, which grouping changes.
      if (chosen && !chosen.output) await saveZone(savedZone(zone));
      return task(roon, zone);
    });
    await showHUD(message);
    await refreshMenuBar();
  } catch (error) {
    await showFailure(error);
  }
}

const EXPLANATIONS: Record<string, string> = {
  // Roon may or may not have done what was asked, so this is not repeated for the user.
  NetworkError: "The connection was interrupted. Check Roon, then try again.",
  InvalidItemKey: "This list is out of date. Go back or search again.",
  // Roon has restarted and forgotten what was open.
  SessionNotFound: "This list is out of date. Close this command and open it again.",
};
export const explain = (error: unknown) => {
  const reason = error instanceof Error ? error.message : String(error);
  return EXPLANATIONS[reason] ?? reason;
};

export const showFailure = async (error: unknown): Promise<void> => {
  const message = explain(error);
  // The menu bar has no window that could show a toast.
  if (environment.entryPointMode === "menu-bar") return showHUD(message);
  await showFailureToast(error, {
    title: "Roon",
    message,
    primaryAction: message.startsWith("Not connected")
      ? { title: "Connect to Roon", onAction: () => open("connect") }
      : /^(Choose a zone|Zone ".*" not found)/.test(message)
        ? { title: "Select Zone", onAction: () => open("select-zone") }
        : undefined,
  });
};
