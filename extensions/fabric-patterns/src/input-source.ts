import {
  BrowserExtension,
  Clipboard,
  environment,
  getFrontmostApplication,
  getSelectedFinderItems,
  getSelectedText,
} from "@raycast/api";
import { statSync } from "node:fs";
import type { Readers } from "../lib/input";
import type { TabReaders } from "../lib/tab";

/** True when Raycast's browser extension is installed and connected; Run on Current Tab shows only then. */
export const canReadTabs = () => environment.canAccess(BrowserExtension);

export const tabReaders: TabReaders = {
  tabs: async () =>
    (await BrowserExtension.getTabs()).map((t) => ({ id: t.id, url: t.url, title: t.title, active: t.active })),
  content: (tabId) => BrowserExtension.getContent({ format: "markdown", tabId }),
};

export const raycastReaders: Readers = {
  frontmostApp: async () => {
    const a = await getFrontmostApplication();
    return { name: a.name, bundleId: a.bundleId };
  },
  finderPaths: async () => (await getSelectedFinderItems()).map((i) => i.path),
  isFile: (p) => {
    try {
      return statSync(p).isFile();
    } catch {
      return false;
    }
  },
  selectedText: getSelectedText,
  clipboardText: () => Clipboard.readText(),
};
