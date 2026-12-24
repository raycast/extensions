import { BrowserExtension, Cache, Clipboard, environment, getPreferenceValues, LocalStorage } from "@raycast/api";
import { addEntry, type HistoryEntry } from "./history";
import { fetchSegments, type Segment, type Track, type Video, videoIdFromInput, videoIdFromLink } from "./youtube";

const cache = new Cache({ namespace: "transcripts" });
const HISTORY_KEY = "history";

/** Keeps transcripts on disk so each video and language is only downloaded once. */
export async function getSegments(video: Video, track: Track): Promise<Segment[]> {
  const key = `${video.id}/${track.id}`;
  const cached = cache.get(key);
  if (cached) return JSON.parse(cached) as Segment[];

  const segments = await fetchSegments(video, track);
  cache.set(key, JSON.stringify(segments));
  return segments;
}

export async function readHistory(): Promise<HistoryEntry[]> {
  const saved = await LocalStorage.getItem<string>(HISTORY_KEY);
  return saved ? (JSON.parse(saved) as HistoryEntry[]) : [];
}

export async function addToHistory({ id, title, channel }: Video): Promise<void> {
  await saveHistory(addEntry(await readHistory(), { id, title, channel, openedAt: Date.now() }));
}

export async function removeFromHistory(id: string): Promise<void> {
  await saveHistory((await readHistory()).filter((entry) => entry.id !== id));
}

/** Also deletes the saved transcripts. */
export async function clearHistory(): Promise<void> {
  await LocalStorage.removeItem(HISTORY_KEY);
  cache.clear();
}

async function saveHistory(entries: HistoryEntry[]): Promise<void> {
  await LocalStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
}

/** Uses the typed link, then a link in the clipboard, then the active browser tab. */
export async function findVideoId(typed?: string): Promise<string | undefined> {
  if (typed?.trim()) {
    const id = videoIdFromInput(typed);
    if (!id) throw new Error("That is not a YouTube video link");
    return id;
  }

  const clipboardId = videoIdFromLink((await Clipboard.readText()) ?? "");
  if (clipboardId) return clipboardId;

  // Tabs are only readable when Raycast's browser extension is installed.
  if (!environment.canAccess(BrowserExtension)) return undefined;
  try {
    const tabs = await BrowserExtension.getTabs();
    return tabs
      .filter((tab) => tab.active)
      .map((tab) => videoIdFromLink(tab.url))
      .find(Boolean);
  } catch {
    return undefined;
  }
}

export function preferredLanguages(): string[] {
  const { languages } = getPreferenceValues<{ languages?: string }>();
  return (languages ?? "")
    .split(",")
    .map((language) => language.trim())
    .filter(Boolean);
}
