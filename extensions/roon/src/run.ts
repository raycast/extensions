import { environment, launchCommand, LaunchType, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { connectRoon, type Roon } from "./roon";
import { loadRecent, loadZone, saveLast, saveRecent, saveZone, store, turn } from "./store";
import {
  describeZone,
  noZone,
  pickZone,
  recentZone,
  Refusal,
  savedZone,
  type SavedZone,
  type Zone,
  type ZoneInWords,
} from "./view";

// A task that is no longer wanted ends at once. It has no connection after that, so nothing more reaches Roon.
export async function withRoon<T>(task: (roon: Roon) => Promise<T>, isWanted?: () => boolean): Promise<T> {
  let disconnect: (() => void) | undefined;
  let isOver = false;
  let timeout: NodeJS.Timeout | undefined;
  let check: NodeJS.Timeout | undefined;
  const unwanted = new Promise<never>((_, reject) => {
    if (isWanted) check = setInterval(() => isWanted() || reject(new Error("Not wanted any more")), 100);
  });
  try {
    const connected = new Promise<Roon>((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error("Not connected. Run Connect to Roon first.")), 8000);
      const onChange = (next: Roon | undefined) => {
        if (!next) return;
        // Shown by a widget or menu bar player that is waiting for this command to finish.
        saveLast({ zones: next.zones, at: Date.now() });
        resolve(next);
      };
      const onStart = (stop: () => void) => (isOver ? stop() : (disconnect = stop));
      connectRoon({ store, turn, brief: true, onChange }).then(onStart, reject);
    });
    const roon = await Promise.race([connected, unwanted]);
    return await Promise.race([task(roon), unwanted]);
  } finally {
    isOver = true;
    clearInterval(check);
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
export const open = (name: string, context?: object) =>
  launchCommand({ name, type: LaunchType.UserInitiated, context }).catch(showFailure);

// Opens a screen from a tool of the AI and hands over what it shows. Raycast refuses that for a command that is turned off,
// and then the answer has to say it in words.
export const showScreen = (name: string, context: object) =>
  launchCommand({ name, type: LaunchType.UserInitiated, context }).then(
    () => true,
    () => false,
  );

type ZoneTask = (roon: Roon, zone: Zone) => Promise<string>;

// Runs a task in the zone that a Quicklink or the AI asks for and in no other, or else in the current one.
export const inZone = (task: ZoneTask, wanted?: SavedZone, isWanted?: () => boolean) =>
  withRoon(async (roon) => {
    const { zones } = roon;
    const [chosen, recent] = await Promise.all([loadZone(), loadRecent()]);
    const zone = pickZone(zones, wanted ?? chosen, recent);
    if (!zone && wanted) {
      const names = zones.map(({ display_name }) => display_name).join(", ");
      const others = names ? `Zones: ${names}` : noZone(zones);
      throw new Refusal("zone", `${wanted.name} is not available. ${others}`);
    }
    if (!zone) throw new Error(noZone(zones, chosen));
    if (wanted) {
      const message = await task(roon, zone);
      // Not before, because the next Pause would go to a zone where nothing was played.
      await saveRecent(recentZone(zone, zones));
      return message;
    }
    await saveRecent(recentZone(zone, zones));
    // Earlier versions saved the name alone, which grouping changes.
    if (chosen && !chosen.output) await saveZone(savedZone(zone));
    return task(roon, zone);
  }, isWanted);

// Runs a command on the current zone and reports the result it returns.
export async function runOnZone(task: ZoneTask) {
  try {
    await showHUD(await inZone(task));
    await refreshMenuBar();
  } catch (error) {
    await showFailure(error);
  }
}

const inWords = (error: unknown): never => {
  throw new Error(explain(error), { cause: error });
};

// For the AI, which passes on what it gets, also an error.
export const withRoonForAI = <T>(task: (roon: Roon) => Promise<T>) => withRoon(task).catch(inWords);

// Without a name, the AI learns from the result which zone it was.
export async function runForAI(task: ZoneTask, name?: string): Promise<string> {
  const told: ZoneTask = async (roon, zone) => `${await task(roon, zone)} in ${zone.display_name}`;
  const message = await inZone(told, name ? { name } : undefined).catch(inWords);
  await refreshMenuBar();
  return message;
}

export async function zonesForAI(zones: Zone[]): Promise<ZoneInWords[]> {
  const current = pickZone(zones, ...(await Promise.all([loadZone(), loadRecent()])));
  return zones.map((zone) => describeZone(zone, zone === current));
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
  if (error instanceof Refusal) {
    // Not a failure to report, which showFailureToast would offer.
    const search = { title: "Search Roon", onAction: () => open("search") };
    const primaryAction = error.reason === "zone" ? undefined : search;
    await showToast({ style: Toast.Style.Failure, title: "Roon", message, primaryAction });
    return;
  }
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
