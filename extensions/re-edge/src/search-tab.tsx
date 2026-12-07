import { Icon, List } from "@raycast/api";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getOpenTabs } from "./actions";
import { EdgeListItems, NotInstalledError, UnknownError } from "./components";
import { Tab } from "./types/interfaces";
import { geNotInstalledMessage } from "./utils/messageUtils";

interface WindowGroup {
  hwnd: number;
  windowsIndex: number;
  minimized: boolean;
  tabs: Tab[];
}

export default function Command() {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorView, setErrorView] = useState<React.ReactNode | undefined>();

  const loadTabs = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await getOpenTabs();
      setTabs(result);
      setErrorView(undefined);
    } catch (error: unknown) {
      if (error instanceof Error && error.message === geNotInstalledMessage()) {
        setErrorView(<NotInstalledError />);
      } else {
        console.error(error);
        setErrorView(<UnknownError />);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTabs();
  }, [loadTabs]);

  const handleTabClosed = useCallback((closedTab: Tab) => {
    setTabs((prev) => prev.filter((t) => t.key() !== closedTab.key()));
  }, []);

  const playingTabs = useMemo(() => tabs.filter((t) => t.audio === "playing"), [tabs]);

  const windowGroups = useMemo<WindowGroup[]>(() => {
    const map = new Map<number, WindowGroup>();
    for (const tab of tabs) {
      let group = map.get(tab.hwnd);
      if (!group) {
        group = {
          hwnd: tab.hwnd,
          windowsIndex: tab.windowsIndex,
          minimized: tab.minimized,
          tabs: [],
        };
        map.set(tab.hwnd, group);
      }
      group.tabs.push(tab);
    }
    return Array.from(map.values());
  }, [tabs]);

  if (errorView) {
    return errorView as React.ReactElement;
  }

  const multipleWindows = windowGroups.length > 1;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search open Edge tabs...">
      {!isLoading && tabs.length === 0 ? (
        <List.EmptyView
          icon={Icon.Globe}
          title="No Open Tabs"
          description="Open a Microsoft Edge window to see your tabs here."
        />
      ) : (
        <>
          {playingTabs.length > 0 ? (
            <List.Section title="Playing Audio" subtitle={`${playingTabs.length}`}>
              {playingTabs.map((tab) => (
                <EdgeListItems.TabList
                  key={`audio-${tab.key()}`}
                  tab={tab}
                  allTabs={tabs}
                  onTabClosed={handleTabClosed}
                  onRefresh={loadTabs}
                />
              ))}
            </List.Section>
          ) : null}

          {multipleWindows
            ? windowGroups.map((group) => {
                const sectionTitle = group.minimized
                  ? `Window ${group.windowsIndex} — Minimized`
                  : `Window ${group.windowsIndex}`;
                return (
                  <List.Section
                    key={`win-${group.hwnd}`}
                    title={sectionTitle}
                    subtitle={`${group.tabs.length} ${group.tabs.length === 1 ? "tab" : "tabs"}`}
                  >
                    {group.tabs.map((tab) => (
                      <EdgeListItems.TabList
                        key={tab.key()}
                        tab={tab}
                        allTabs={tabs}
                        onTabClosed={handleTabClosed}
                        onRefresh={loadTabs}
                      />
                    ))}
                  </List.Section>
                );
              })
            : tabs.map((tab) => (
                <EdgeListItems.TabList
                  key={tab.key()}
                  tab={tab}
                  allTabs={tabs}
                  onTabClosed={handleTabClosed}
                  onRefresh={loadTabs}
                />
              ))}
        </>
      )}
    </List>
  );
}
