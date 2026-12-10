import { useEffect, useMemo, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { NotInstalledView } from "./components/NotInstalledView";
import { useOpenTabs, usePinnedSpaceLookup, useSearchInstalled } from "./hooks/useSearchBrowser";
import { closeTabWithFeedback, switchToOpenTab } from "./lib/close-tab-action";
import { PRIVACY_AUTOMATION_URL } from "./lib/constants";
import { getSiteIcon, getSpaceColor } from "./lib/data";
import { openUrlInPrivateTabWithFeedback, startNewPrivateTabWithFeedback } from "./lib/private-tab-action";
import { SearchTab } from "./lib/types";
import { formatMarkdownLink, getDomain, matchesQuery } from "./lib/utils";

export default function CloseTabsCommand() {
  const [searchText, setSearchText] = useState("");
  const [selectedSpace, setSelectedSpace] = useState("all");

  const { data: installed, isLoading: checkingInstall } = useSearchInstalled();
  const { data, error, isLoading, revalidate, revalidateLiveTabs, markTabClosed, confirmTabClosed, restoreTab } =
    useOpenTabs();

  const hasPinnedTabsForSpace = usePinnedSpaceLookup(data?.pins);

  const liveTabs = useMemo(() => {
    return (data?.tabs ?? []).filter((tab) => tab.source === "live");
  }, [data]);

  const spaceOptions = useMemo(() => {
    const names = new Set<string>();
    for (const tab of liveTabs) {
      if (tab.space !== "Unknown Space") names.add(tab.space);
    }
    return Array.from(names);
  }, [liveTabs]);

  const effectiveSelectedSpace =
    selectedSpace !== "all" && spaceOptions.includes(selectedSpace) ? selectedSpace : "all";

  useEffect(() => {
    if (selectedSpace !== "all" && !spaceOptions.includes(selectedSpace)) {
      setSelectedSpace("all");
    }
  }, [selectedSpace, spaceOptions]);

  const filteredTabs = useMemo(() => {
    return liveTabs.filter((tab) => {
      if (effectiveSelectedSpace !== "all" && tab.space !== effectiveSelectedSpace) return false;
      return matchesQuery(searchText, tab.title, tab.url, tab.space, tab.profile);
    });
  }, [liveTabs, searchText, effectiveSelectedSpace]);

  const groupedTabSections = useMemo(() => {
    const groups = new Map<string, SearchTab[]>();
    const windowOrder = new Map<number, number>();
    for (const tab of filteredTabs) {
      if (!windowOrder.has(tab.windowId)) {
        windowOrder.set(tab.windowId, windowOrder.size + 1);
      }
    }
    const multiWindow = windowOrder.size > 1;

    for (const tab of filteredTabs) {
      const windowNum = windowOrder.get(tab.windowId) ?? 1;
      const key = multiWindow ? `${tab.space} · Window ${windowNum}` : tab.space;
      const list = groups.get(key) ?? [];
      list.push(tab);
      groups.set(key, list);
    }

    return Array.from(groups.entries());
  }, [filteredTabs]);

  if (!checkingInstall && installed === false) {
    return <NotInstalledView />;
  }

  const spaces = data?.spaces ?? [];

  const handleSwitchToTab = async (tab: SearchTab, spaceHasPins: boolean) => {
    await switchToOpenTab(tab, { hasPinnedTabs: spaceHasPins, skipFastKeyCode: isLoading });
  };

  return (
    <List
      isLoading={checkingInstall || isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Select an open tab and press Return to close it..."
      filtering={false}
      searchBarAccessory={
        spaceOptions.length > 1 ? (
          <List.Dropdown tooltip="Filter by Space" value={effectiveSelectedSpace} onChange={setSelectedSpace}>
            <List.Dropdown.Item title="All Spaces" value="all" icon={Icon.Layers} />
            {spaceOptions.map((name) => (
              <List.Dropdown.Item
                key={name}
                title={name}
                value={name}
                icon={{ source: Icon.CircleFilled, tintColor: getSpaceColor(name, spaces) }}
              />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {error && (
        <List.Section title="Data Read Error">
          <List.Item
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
            title="Failed to read Search Browser data"
            subtitle={error.message}
            actions={
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {data?.permissionDenied && (
        <List.Section title="Permission Required">
          <List.Item
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
            title="Allow Raycast to read live tabs from Search Browser"
            subtitle="Automation permission is required to list and close open tabs"
            actions={
              <ActionPanel>
                <Action.Open title="Open Automation Settings" target={PRIVACY_AUTOMATION_URL} icon={Icon.Gear} />
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {groupedTabSections.map(([sectionTitle, tabs]) => (
        <List.Section key={sectionTitle} title={sectionTitle} subtitle={`${tabs.length}`}>
          {tabs.map((tab) => {
            const accessories: List.Item.Accessory[] = [];
            if (tab.isActive && !isLoading) {
              accessories.push({ tag: { value: "Active", color: Color.Green } });
            }
            if (tab.profile && tab.profile !== "Personal" && tab.profile !== tab.space) {
              accessories.push({ tag: tab.profile, icon: Icon.Person });
            }
            const spaceHasPins = hasPinnedTabsForSpace(tab.space);

            return (
              <List.Item
                key={tab.id}
                icon={getSiteIcon(tab.url)}
                title={tab.title}
                subtitle={getDomain(tab.url)}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action
                        title="Close Tab"
                        icon={Icon.XMarkCircle}
                        style={Action.Style.Destructive}
                        onAction={() =>
                          closeTabWithFeedback(tab, {
                            hasPinnedTabs: spaceHasPins,
                            isLoading,
                            onRefresh: revalidateLiveTabs,
                            onOptimisticRemove: markTabClosed,
                            onCloseConfirmed: confirmTabClosed,
                            onRollback: restoreTab,
                          })
                        }
                      />
                      <Action
                        title="Switch to Tab"
                        icon={Icon.Window}
                        onAction={() => handleSwitchToTab(tab, spaceHasPins)}
                      />
                      <Action
                        title="Open in Private Tab"
                        icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                        onAction={() => openUrlInPrivateTabWithFeedback(tab.url)}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Copy">
                      <Action.CopyToClipboard
                        title="Copy URL"
                        content={tab.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action.CopyToClipboard
                        title="Copy Title"
                        content={tab.title}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
                      />
                      <Action.CopyToClipboard
                        title="Copy as Markdown Link"
                        content={formatMarkdownLink(tab.title, tab.url)}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                      />
                    </ActionPanel.Section>

                    <ActionPanel.Section>
                      <Action
                        title="New Private Tab"
                        icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                        onAction={startNewPrivateTabWithFeedback}
                      />
                      <Action
                        title="Refresh"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={revalidate}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}

      {filteredTabs.length === 0 && !error && !data?.permissionDenied && !isLoading && (
        <List.EmptyView
          icon={Icon.XMarkCircle}
          title={data?.isRunning ? "No Open Tabs to Close" : "Search Browser Is Not Running"}
          description={
            data?.isRunning
              ? "Open tabs will appear here. Private tabs are hidden for privacy."
              : "Launch Search Browser to view and close open tabs."
          }
          actions={
            <ActionPanel>
              <Action
                title="New Private Tab"
                icon={{ source: Icon.EyeDisabled, tintColor: Color.Purple }}
                shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                onAction={startNewPrivateTabWithFeedback}
              />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
