import { LaunchProps, LaunchType, LocalStorage, getPreferenceValues, showHUD } from "@raycast/api";
import { AlertState, openingMessage, sessionOpenings } from "./lib/alerts";
import { loadSchedules, readFavorites } from "./lib/data";
import { marketsById, toEntries } from "./lib/markets";

const STATE_KEY = "session-alerts:state";

async function readState(): Promise<AlertState | undefined> {
  try {
    const raw = await LocalStorage.getItem<string>(STATE_KEY);
    return raw ? (JSON.parse(raw) as AlertState) : undefined;
  } catch {
    return undefined;
  }
}

/** Runs every minute in the background and shows a HUD when a favorite market's session starts. */
export default async function Command({ launchType }: LaunchProps) {
  const userInitiated = launchType === LaunchType.UserInitiated;
  try {
    await checkSessions(userInitiated);
  } catch (error) {
    console.error("Session alerts check failed", error);
    if (userInitiated) await showHUD("Could not check market sessions. Try again later.").catch(console.error);
  }
}

async function checkSessions(userInitiated: boolean) {
  const { sessionAlerts, alertScope } = getPreferenceValues<Preferences>();

  if (!sessionAlerts) {
    await LocalStorage.removeItem(STATE_KEY);
    if (userInitiated) await showHUD("Session alerts are off. Turn them on in the extension's settings.");
    return;
  }

  const [{ markets, calendars }, favorites, previous] = await Promise.all([
    loadSchedules(),
    readFavorites(),
    readState(),
  ]);
  const now = new Date();
  const entries = toEntries(marketsById(favorites, markets), calendars, now);
  const { openings, next } = sessionOpenings(previous, entries, now, alertScope);
  await LocalStorage.setItem(STATE_KEY, JSON.stringify(next));

  if (userInitiated) {
    await showHUD("Session alerts on: you'll be notified when a favorite market's session opens.");
    return;
  }
  const message = openingMessage(openings);
  if (message) await showHUD(message);
}
