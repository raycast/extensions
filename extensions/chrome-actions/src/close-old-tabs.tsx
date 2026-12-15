import { Action, ActionPanel, Alert, Color, Icon, List, confirmAlert, showHUD } from "@raycast/api";
import { getFavicon, useCachedPromise, useCachedState } from "@raycast/utils";
import { useState } from "react";
import { getBrowserName } from "./actions/browser";
import { formatAge, readTabSessionInfo, TabSessionInfo } from "./actions/session";
import { ChromeTab, closeChromeTabs, listChromeTabs } from "./actions/tabs";

const DAY_OPTIONS = [1, 3, 5, 7];
const DAY_MS = 24 * 60 * 60 * 1000;

interface TabWithAge {
  tab: ChromeTab;
  info?: TabSessionInfo;
}

function keyOf(tab: ChromeTab) {
  return `${tab.windowId}-${tab.id}`;
}

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

async function loadTabs(): Promise<TabWithAge[]> {
  const [tabs, info] = await Promise.all([listChromeTabs(), readTabSessionInfo()]);
  return tabs.map((tab) => ({ tab, info: info.get(tab.id) }));
}

/** Review and close tabs that have not been used for a number of days. Pinned tabs are always kept. */
export default function CloseOldTabs() {
  const browser = getBrowserName();
  const [days, setDays] = useCachedState("close-old-tabs-days", "5");
  const [kept, setKept] = useState<Set<string>>(new Set());
  const { data = [], isLoading, mutate } = useCachedPromise(loadTabs);

  const now = Date.now();
  const threshold = Number(days) * DAY_MS;
  const candidates = data
    .filter(({ tab, info }) => {
      if (tab.isVisible || kept.has(keyOf(tab)) || !info || info.pinned || !info.lastActive) {
        return false;
      }
      return now - info.lastActive.getTime() >= threshold;
    })
    .sort((a, b) => (a.info?.lastActive?.getTime() ?? 0) - (b.info?.lastActive?.getTime() ?? 0));
  const pinnedCount = data.filter(({ info }) => info?.pinned).length;

  async function closeTabs(targets: TabWithAge[]) {
    const closing = new Set(targets.map(({ tab }) => keyOf(tab)));
    try {
      await mutate(
        closeChromeTabs(
          targets.map(({ tab }) => tab),
          "Old tabs",
        ),
        { optimisticUpdate: (current = []) => current.filter(({ tab }) => !closing.has(keyOf(tab))) },
      );
      await showHUD(`Closed ${targets.length} tab${targets.length === 1 ? "" : "s"}`);
    } catch (error) {
      await showHUD(`❌ ${error instanceof Error ? error.message : "Could not close tabs"}`);
    }
  }

  async function closeAll() {
    const confirmed = await confirmAlert({
      title: `Close ${candidates.length} tab${candidates.length === 1 ? "" : "s"}?`,
      message: `Tabs not used for ${days}+ days. Pinned tabs are kept.`,
      primaryAction: { title: "Close Tabs", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) {
      await closeTabs(candidates);
    }
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={`Old tabs in ${browser}`}
      searchBarAccessory={
        <List.Dropdown tooltip="Not used for" value={days} onChange={setDays}>
          {DAY_OPTIONS.map((option) => (
            <List.Dropdown.Item key={option} title={`${option} day${option === 1 ? "" : "s"}`} value={String(option)} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title={`No tabs unused for ${days}+ days`}
        description="Pinned tabs and the visible tab of each window are never listed."
        icon={Icon.CheckCircle}
      />
      <List.Section
        title={`Not used for ${days}+ days`}
        subtitle={`${candidates.length} tab${candidates.length === 1 ? "" : "s"} · ${pinnedCount} pinned kept`}
      >
        {candidates.map((entry) => {
          const { tab, info } = entry;
          const age = info?.lastActive ? formatAge(now - info.lastActive.getTime()) : "";
          return (
            <List.Item
              key={keyOf(tab)}
              title={tab.title || tab.url}
              subtitle={hostnameOf(tab.url)}
              keywords={[tab.url]}
              icon={/^https?:\/\//i.test(tab.url) ? getFavicon(tab.url, { fallback: Icon.Globe }) : Icon.Globe}
              accessories={[{ tag: { value: age, color: Color.Orange } }]}
              actions={
                <ActionPanel>
                  <Action
                    title={`Close ${candidates.length} Old Tab${candidates.length === 1 ? "" : "s"}`}
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={closeAll}
                  />
                  <Action
                    title="Close This Tab"
                    icon={Icon.XMarkCircle}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => closeTabs([entry])}
                  />
                  <Action
                    title="Keep This Tab"
                    icon={Icon.Checkmark}
                    shortcut={{ modifiers: ["opt"], key: "return" }}
                    onAction={() => setKept((current) => new Set(current).add(keyOf(tab)))}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
