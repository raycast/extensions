import { Cache, LocalStorage } from "@raycast/api";
import { History, autoClose, dayKey, parseHistory, syncThing } from "./check-in";

// Only used when the daily check-in preference is on. With it off, nothing is written here.
const KEY = "check-in.v1";

export const todayKey = () => dayKey(new Date());

// Reads the saved days, closes any day left open and lines today up with the thing in the menu bar.
// A value that cannot be parsed is kept as a backup instead of being overwritten.
export async function loadHistory(): Promise<History> {
  const raw = await LocalStorage.getItem<string>(KEY);
  let history: History = { days: {} };
  if (raw) {
    const parsed = parseHistory(raw);
    if (parsed) history = parsed;
    else await LocalStorage.setItem(`${KEY}.bak`, raw);
  }
  const today = todayKey();
  const next = syncThing(autoClose(history, today), today, new Cache().get("onething"));
  if (JSON.stringify(next) !== JSON.stringify(history)) await LocalStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

// Every change re-reads what is saved first, so two quick clicks cannot overwrite each other.
export async function updateHistory(change: (history: History, today: string) => History): Promise<History> {
  const history = await loadHistory();
  const next = change(history, todayKey());
  if (next !== history) await LocalStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export async function deleteHistory() {
  await LocalStorage.removeItem(KEY);
  await LocalStorage.removeItem(`${KEY}.bak`);
}
