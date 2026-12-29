import { environment, launchCommand, LaunchType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { connectRoon, type Roon } from "./roon";
import { loadRecent, loadZone, saveLast, saveRecent, store, turn } from "./store";
import { pickZone, type Zone } from "./view";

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
export const refreshMenuBar = () =>
  launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(() => undefined);

// Raycast refuses to open a command that the user has turned off.
export const open = (name: string) => launchCommand({ name, type: LaunchType.UserInitiated }).catch(showFailure);

// Runs a command on the current zone and reports the result it returns.
export async function runOnZone(task: (roon: Roon, zone: Zone) => Promise<string>) {
  try {
    const message = await withRoon(async (roon) => {
      const name = await loadZone();
      const zone = pickZone(roon.zones, name, await loadRecent());
      if (!zone) throw new Error(name ? `Zone "${name}" not found` : "Nothing is playing");
      await saveRecent(zone.display_name);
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
      : undefined,
  });
};
