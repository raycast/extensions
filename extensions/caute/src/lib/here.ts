/**
 * What the person is looking at, to save: the page in their browser, words they selected, files in Finder. Read only
 * when a save command runs, and shown before it is sent, except by Save This Page, which sends the page's address.
 */

import {
  BrowserExtension,
  Clipboard,
  environment,
  getFrontmostApplication,
  getSelectedFinderItems,
  getSelectedText,
} from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { isAddress } from "./save";

export interface Page {
  url: string;
  title?: string;
}

const CHROMIUM = new Set([
  "com.google.Chrome",
  "com.brave.Browser",
  "com.microsoft.edgemac",
  "com.vivaldi.Vivaldi",
  "company.thebrowser.Browser",
]);

const frontmost = () =>
  getFrontmostApplication().then(
    (app) => app.bundleId ?? "",
    () => "",
  );

/** The page in the window in front, asked of the browser itself, which macOS asks the person to allow once. */
async function askTheBrowser(app: string): Promise<Page | null> {
  const tab =
    app === "com.apple.Safari"
      ? "set t to current tab of front window\nreturn (URL of t) & linefeed & (name of t)"
      : CHROMIUM.has(app)
        ? "set t to active tab of front window\nreturn (URL of t) & linefeed & (title of t)"
        : null;
  if (!tab) return null;
  const said = await runAppleScript(`tell application id "${app}"\n${tab}\nend tell`).catch(() => "");
  const [url, ...title] = said.split("\n");
  return isAddress(url.trim()) ? { url: url.trim(), title: title.join(" ").trim() || undefined } : null;
}

/** The page being looked at. With several windows open, the one in front, or null rather than a guess. */
export async function currentPage(): Promise<Page | null> {
  const app = await frontmost();
  if (environment.canAccess(BrowserExtension)) {
    const open = await BrowserExtension.getTabs().catch(() => []);
    const active = open.filter((t) => t.active && isAddress(t.url));
    if (active.length === 1) return { url: active[0].url, title: active[0].title };
  }
  return askTheBrowser(app);
}

export async function selectedWords(): Promise<string | null> {
  const words = await getSelectedText().catch(() => "");
  return words.trim() ? words : null;
}

export async function selectedFiles(): Promise<string[]> {
  if ((await frontmost()) !== "com.apple.finder") return [];
  const items = await getSelectedFinderItems().catch(() => []);
  const files: string[] = [];
  for (const { path } of items) if ((await stat(path).catch(() => null))?.isFile()) files.push(path);
  return files;
}

export async function clipboard(): Promise<{ text: string; files: string[] }> {
  const { text, file } = await Clipboard.read();
  return file ? { text: "", files: [file.startsWith("file:") ? fileURLToPath(file) : file] } : { text, files: [] };
}
