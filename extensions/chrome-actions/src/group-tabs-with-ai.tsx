import { Action, ActionPanel, AI, Color, Icon, Keyboard, List, environment, showToast, Toast } from "@raycast/api";
import { getFavicon, showFailureToast, usePromise } from "@raycast/utils";
import { formatMarkdownList } from "./actions/tab-actions";
import { ChromeTab, closeChromeTabs, focusChromeTab, listChromeTabs } from "./actions/tabs";

const MAX_TABS = 150;

interface TabGroup {
  name: string;
  tabs: ChromeTab[];
}

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

async function groupTabsWithAI(): Promise<TabGroup[]> {
  const tabs = (await listChromeTabs()).slice(0, MAX_TABS);
  if (tabs.length === 0) return [];

  const lines = tabs.map((tab, i) => `${i + 1}. ${tab.title.slice(0, 80)} | ${hostnameOf(tab.url)}`).join("\n");
  const prompt = `Group these browser tabs by topic or task. Use 3 to 10 short, specific group names (1-3 words). Every tab number must appear in exactly one group. Reply with JSON only, no prose, in this shape: {"groups":[{"name":"Group name","tabs":[1,2]}]}

Tabs:
${lines}`;

  const answer = await AI.ask(prompt, { creativity: "none" });
  const json = answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1);
  const parsed = JSON.parse(json) as { groups?: { name?: string; tabs?: number[] }[] };

  const seen = new Set<number>();
  const groups: TabGroup[] = [];
  for (const group of parsed.groups ?? []) {
    const members = (group.tabs ?? [])
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= tabs.length && !seen.has(n))
      .map((n) => {
        seen.add(n);
        return tabs[n - 1];
      });
    if (members.length > 0) groups.push({ name: group.name?.trim() || "Other", tabs: members });
  }
  const leftover = tabs.filter((_, i) => !seen.has(i + 1));
  if (leftover.length > 0) groups.push({ name: "Other", tabs: leftover });
  return groups.sort((a, b) => b.tabs.length - a.tabs.length);
}

/** Asks Raycast AI to cluster the open tabs by topic, then lists them group by group. */
export default function GroupTabsWithAI() {
  const canUseAI = environment.canAccess(AI);
  const {
    data: groups = [],
    isLoading,
    revalidate,
  } = usePromise(async () => (canUseAI ? groupTabsWithAI() : []), [], {
    onError: (error) => {
      void showFailureToast(error, { title: "Could not group tabs" });
    },
  });

  if (!canUseAI) {
    return (
      <List>
        <List.EmptyView
          title="Raycast AI is not available"
          description="Group Tabs with AI needs Raycast Pro with AI."
          icon={Icon.Stars}
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search grouped tabs">
      <List.EmptyView title={isLoading ? "Grouping tabs…" : "No tabs"} icon={Icon.Stars} />
      {groups.map((group) => (
        <List.Section key={group.name} title={group.name} subtitle={`${group.tabs.length}`}>
          {group.tabs.map((tab) => (
            <List.Item
              key={tab.id}
              title={tab.title || tab.url}
              subtitle={hostnameOf(tab.url)}
              keywords={[tab.url, group.name]}
              icon={getFavicon(tab.url, { fallback: Icon.Globe })}
              accessories={tab.isActive ? [{ tag: { value: "Active", color: Color.Green } }] : []}
              actions={
                <ActionPanel>
                  <Action title="Switch to Tab" icon={Icon.ArrowRight} onAction={() => focusChromeTab(tab)} />
                  <Action.CopyToClipboard
                    title={`Copy "${group.name}" as Markdown`}
                    content={formatMarkdownList(group.tabs)}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action
                    title={`Close "${group.name}" Tabs`}
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                    onAction={async () => {
                      await closeChromeTabs(group.tabs, `Group: ${group.name}`);
                      await showToast({ style: Toast.Style.Success, title: `Closed ${group.tabs.length} tabs` });
                      revalidate();
                    }}
                  />
                  <Action
                    title="Regroup"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
