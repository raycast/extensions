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
import { type Page, pageIn } from "./browsers";

export type { Page };

const frontmost = () =>
  getFrontmostApplication().then(
    (app) => app.bundleId ?? "",
    () => "",
  );

/** The page being looked at, or null when the app in front isn't a browser or can't say. */
export async function currentPage(): Promise<Page | null> {
  return pageIn(await frontmost(), {
    ask: runAppleScript,
    tabs: async () => (environment.canAccess(BrowserExtension) ? BrowserExtension.getTabs() : []),
  });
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
