import { AI, environment, getPreferenceValues, LocalStorage, open, showInFinder } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { addHistoryEntry, HistoryEntry, parseHistory, removeHistoryEntry } from "./history";
import { exportFileName, htmlDocument, markdownToHtml, RenderOptions, titleFromMarkdown } from "./render";

export type PrimaryCopyAction = "rich-text" | "markdown" | "html";

export function renderOptions(): RenderOptions {
  const preferences = getPreferenceValues<Preferences>();
  return { githubLineBreaks: preferences.githubLineBreaks, sanitize: preferences.sanitizeHtml };
}

export function primaryCopyAction(): PrimaryCopyAction {
  return getPreferenceValues<Preferences>().primaryCopyAction ?? "rich-text";
}

export function canUseAI(): boolean {
  return environment.canAccess(AI);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// History

const HISTORY_KEY = "history";

export async function loadHistory(): Promise<HistoryEntry[]> {
  return parseHistory(await LocalStorage.getItem<string>(HISTORY_KEY));
}

async function saveHistory(entries: HistoryEntry[]) {
  await LocalStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
}

/** Documents above this size are previewed but not kept, so LocalStorage stays small. */
const MAX_HISTORY_DOCUMENT_LENGTH = 100_000;

export async function rememberPreview(markdown: string, id: string = randomUUID()) {
  if (!markdown.trim() || markdown.length > MAX_HISTORY_DOCUMENT_LENGTH) return;
  await saveHistory(addHistoryEntry(await loadHistory(), markdown, id, Date.now()));
}

export async function forgetPreview(id: string) {
  await saveHistory(removeHistoryEntry(await loadHistory(), id));
}

export async function clearHistory() {
  await LocalStorage.removeItem(HISTORY_KEY);
}

// Export

/** Writes a styled, standalone HTML page into the extension's support folder and returns its path. */
export async function writeHtmlFile(markdown: string): Promise<string> {
  const title = titleFromMarkdown(markdown);
  const folder = join(environment.supportPath, "exports");
  await mkdir(folder, { recursive: true });
  const path = join(folder, exportFileName(title, markdown));
  // Exported pages are always sanitized: they open in the browser and may come from the clipboard or a file.
  const html = markdownToHtml(markdown, { ...renderOptions(), sanitize: true });
  await writeFile(path, htmlDocument(title, html), "utf8");
  return path;
}

export async function openInBrowser(markdown: string) {
  await open(await writeHtmlFile(markdown));
}

export async function revealHtmlFile(markdown: string) {
  await showInFinder(await writeHtmlFile(markdown));
}
