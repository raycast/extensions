import { Icon } from "@raycast/api";
import { call, Profile } from "../lib";
import { isAwake, MentionTab, searchTabs, tabDescription, tabTitle, tabUri } from "../tab-mention";

type Input = {
  /** What the user typed after choosing the search, empty for the default list. */
  query: string;
};

type Item = {
  title: string;
  uri: string;
  description?: string;
  icon?: string;
};

/**
 * The open tabs offered in the "@" menu of AI Chat, across all profiles: the tab in front and the
 * recently used ones first, or those whose title or URL contains what was typed. Not a tool the
 * AI calls: the chosen tab is read by the resource provider (src/read-resource.ts) when the
 * message is sent.
 */
export default async function (input: Input): Promise<Item[]> {
  const [tabs, profiles] = await Promise.all([
    call<MentionTab[]>("tabs.list"),
    call<Profile[]>("profiles.list").catch(() => [] as Profile[]),
  ]);
  const names = new Map(profiles.map((p) => [p.id, p.name]));
  return searchTabs(tabs ?? [], input.query ?? "").map((tab) => ({
    title: tabTitle(tab),
    uri: tabUri(tab.id),
    description: tabDescription(tab, profiles.length > 1 ? names.get(tab.profile) : undefined),
    icon: isAwake(tab) ? Icon.Globe : Icon.Moon,
  }));
}
