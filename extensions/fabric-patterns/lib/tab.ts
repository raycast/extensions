// Run on Current Tab's input (ISC-122). Pure: the browser readers are injected so the choice of
// tab and the read are bun-testable. Never part of resolveInput: ↵ never reads the browser.
import { classifyText } from "./classify";
import type { Resolved } from "./input";

/** A browser tab as Raycast's browser extension lists it. */
export interface BrowserTab {
  id: number;
  url: string;
  title?: string;
  active: boolean;
}

export interface TabReaders {
  tabs(): Promise<BrowserTab[]>;
  /** The page as reader-mode markdown, read from this tab id and no other. */
  content(tabId: number): Promise<string>;
}

/**
 * Which tab Run on Current Tab reads. The extension reports no focused window, so one active tab is
 * the only certain answer; several active tabs (one per window) or none means asking.
 */
export function chooseTab(
  tabs: BrowserTab[],
): { kind: "one"; tab: BrowserTab } | { kind: "pick"; tabs: BrowserTab[] } | { kind: "none" } {
  const active = tabs.filter((t) => t.active);
  if (active.length === 1) return { kind: "one", tab: active[0] };
  if (active.length > 1) return { kind: "pick", tabs: active };
  return tabs.length ? { kind: "pick", tabs } : { kind: "none" };
}

/**
 * The tab as a run's input. URL and content come from the same tab id, so they always belong
 * together. A YouTube tab runs as its URL (fabric fetches the transcript) and its page is not read.
 * Rejects on an empty page: a run on nothing is never started.
 */
export async function readTab(r: TabReaders, tab: BrowserTab): Promise<Extract<Resolved, { source: "tab" }>> {
  const base = { source: "tab" as const, url: tab.url, ...(tab.title ? { title: tab.title } : {}) };
  if (classifyText(tab.url).kind === "youtube") return { ...base, text: tab.url };
  const text = await r.content(tab.id);
  if (!text.trim()) throw new Error("The tab gave no text to run on.");
  return { ...base, text };
}
