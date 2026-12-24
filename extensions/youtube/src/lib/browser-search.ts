import { showFailureToast } from "@raycast/utils";
import { Clipboard, LocalStorage, getPreferenceValues, getSelectedText, open } from "@raycast/api";

export type Suggestion = { text: string; url?: string };
const historyKey = "browser-search-history";

export function searchUrl(query: string) {
  return "https://www.youtube.com/results?search_query=" + encodeURIComponent(query);
}

export async function selectedQuery() {
  const selection = (await getSelectedText().catch(() => "")).trim();
  if (selection) return selection;
  const { useClipboardFallback } = getPreferenceValues<Preferences.SearchSelectedText>();
  if (useClipboardFallback) {
    const clipboard = (await Clipboard.readText().catch(() => undefined))?.trim();
    if (clipboard) return clipboard;
    throw new Error("Select or copy some text first.");
  }
  throw new Error("Select some text in the active app first.");
}

export async function suggestions(query: string, signal: AbortSignal): Promise<Suggestion[]> {
  const response = await fetch(
    "https://suggestqueries.google.com/complete/search?ds=yt&client=chrome&oe=utf-8&q=" + encodeURIComponent(query),
    { signal },
  );
  if (!response.ok) return [];
  const data: unknown = await response.json();
  if (!Array.isArray(data) || !Array.isArray(data[1])) return [];
  const results: Suggestion[] = [];
  const seen = new Set([query.toLowerCase()]);
  for (const [index, value] of data[1].entries()) {
    if (typeof value !== "string" || !value.trim()) continue;
    const type = data[4]?.["google:suggesttype"]?.[index] ?? "QUERY";
    if (type === "NAVIGATION") {
      if (!/^https?:\/\//i.test(value) || !URL.canParse(value)) continue;
      const url = new URL(value);
      if (url.username || url.password) continue;
      if (seen.has(url.href)) continue;
      seen.add(url.href);
      const title = data[2]?.[index];
      results.push({ text: typeof title === "string" && title.trim() ? title : value, url: url.href });
    } else if (type === "QUERY" && !seen.has(value.toLowerCase())) {
      seen.add(value.toLowerCase());
      results.push({ text: value });
    }
  }
  return results;
}

export async function readHistory(): Promise<string[]> {
  if (!getPreferenceValues<Preferences>().rememberSearchHistory) return [];
  const stored = await LocalStorage.getItem<string>(historyKey);
  if (!stored) return [];
  const values: unknown = JSON.parse(stored);
  return Array.isArray(values) ? values.filter((value) => typeof value === "string") : [];
}

export async function removeHistory(query?: string) {
  if (!getPreferenceValues<Preferences>().rememberSearchHistory) return;
  if (!query) return LocalStorage.removeItem(historyKey);
  const remaining = (await readHistory()).filter((item) => item !== query);
  await LocalStorage.setItem(historyKey, JSON.stringify(remaining));
}

export async function openSearch(query: string) {
  await open(searchUrl(query));
  if (!getPreferenceValues<Preferences>().rememberSearchHistory) return;
  try {
    const previous = await readHistory();
    const history = [query, ...previous.filter((item) => item.toLowerCase() !== query.toLowerCase())];
    await LocalStorage.setItem(historyKey, JSON.stringify(history.slice(0, 50)));
  } catch (error) {
    await showFailureToast(error, { title: "Search opened, but history could not be saved" });
  }
}
