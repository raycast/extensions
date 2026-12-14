import { Action, ActionPanel, Icon, Keyboard, List, PopToRootType, closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { type ReactElement, useCallback, useEffect, useRef, useState } from "react";
import { browserEmptyState, tabsEmptyState } from "./browser-empty-state";

import type { BrowserConfig, BrowserTab, BrowserWindow } from "./browsers/types";
import { getBrowserWindows, focusBrowserTab } from "./browsers/client";
import { partitionBrowserWindows, type BrowserSnapshot } from "./browsers/snapshot";
import { resolvePreviewSelection } from "./browsers/search-preview";
import { useBrowserList, useBrowserSnapshot } from "./use-browser-snapshot";
import { focusNativeWindowById, type Window } from "./windows";
import { FirefoxIntegrationAction } from "./firefox-integration";
import { getWindowAccessories } from "./helpers/window-presentation";
import { getBrowserTabProps, tabActionTitle } from "./helpers/browser-tab-presentation";
import { rankSearch, remainingSearch, searchTerms } from "./helpers/search";
import { useListSearch } from "./helpers/use-list-search";
import { useRaycastReappear } from "./helpers/use-raycast-reappear";
import { searchableTabs, searchBrowserWindows, tabSearchFields } from "./search-results";

async function loadBrowserWindow(
  browser: BrowserConfig,
  windowId: string,
  signal?: AbortSignal,
): Promise<BrowserWindow | null> {
  const windows = await getBrowserWindows(browser, undefined, signal);
  return windows.find((window) => window.id === windowId) ?? null;
}

/**
 * Activates a browser tab and closes the Raycast window.
 */
export async function switchBrowserTab(browser: BrowserConfig, window: BrowserWindow, tab: BrowserTab): Promise<void> {
  try {
    await focusBrowserTab(browser, window, tab);

    await closeMainWindow({ popToRootType: PopToRootType.Immediate });
  } catch (error) {
    await showFailureToast(error, { title: "Failed to switch tab" });
  }
}

function focusWindowAction(browser: BrowserConfig, window: BrowserWindow) {
  if (!window.windowOnlyPID) return null;
  return (
    <Action
      title="Focus Window"
      icon={Icon.AppWindow}
      onAction={async () => {
        try {
          await focusNativeWindowById(Number(window.id), window.windowOnlyPID, browser);
          await closeMainWindow({ popToRootType: PopToRootType.Immediate });
        } catch (error) {
          await showFailureToast(error, { title: "Failed to focus window" });
        }
      }}
    />
  );
}

function workspaceSections(
  windows: BrowserWindow[],
  showSingleSpace: boolean,
  renderTab: (window: BrowserWindow, tab: BrowserTab, showWorkspace: boolean) => ReactElement,
) {
  const groups = new Map<string, { window: BrowserWindow; tab: BrowserTab }[]>();
  for (const window of windows) {
    for (const tab of window.tabs) {
      const key = tab.workspaceId ?? tab.workspace ?? "";
      const group = groups.get(key);
      if (group) group.push({ window, tab });
      else groups.set(key, [{ window, tab }]);
    }
  }
  const named = groups.size - Number(groups.has(""));
  if (named < (showSingleSpace ? 1 : 2)) return null;
  return Array.from(groups, ([key, rows]) => (
    <List.Section key={key} title={rows[0].tab.workspace || "Other Tabs"} subtitle={String(rows.length)}>
      {rows.map(({ window, tab }) => renderTab(window, tab, false))}
    </List.Section>
  ));
}

function renderWindowTabs(
  browser: BrowserConfig,
  window: BrowserWindow,
  query: string,
  renderTab: (tab: BrowserTab, showWorkspace: boolean) => ReactElement,
) {
  if (searchTerms(query).length > 0) {
    const ranked = rankSearch(searchableTabs(window, browser.appName, query), query, (tab) =>
      tabSearchFields(tab, browser.appName, window.title),
    );
    return ranked.map((tab) => renderTab(tab, true));
  }
  return (
    workspaceSections([window], browser.engine === "search", (_, tab) => renderTab(tab, false)) ??
    window.tabs.map((tab) => renderTab(tab, true))
  );
}

/**
 * Displays all tabs belonging to a specific browser window.
 * Used when the browser has multiple windows.
 */
export function BrowserTabsView({
  browser,
  window,
  initialSearchText = "",
}: {
  browser: BrowserConfig;
  window: BrowserWindow;
  initialSearchText?: string;
}) {
  const search = useListSearch(remainingSearch(initialSearchText, [browser.appName, window.title]));
  const abortable = useRef<AbortController | null>(null);
  const load = useCallback(
    (config: BrowserConfig, windowId: string) => loadBrowserWindow(config, windowId, abortable.current?.signal),
    [],
  );
  const {
    data: currentWindow = browser.engine === "search" ? null : window,
    isLoading,
    error,
    revalidate,
  } = useBrowserList(
    browser,
    window.id,
    load,
    window,
    (windows) => windows.find((item) => item.id === window.id) ?? null,
    abortable,
  );
  useRaycastReappear(revalidate);
  const errorMessage = error ? (error instanceof Error ? error.message : String(error)) : "";

  function renderRefreshAction() {
    return (
      <Action
        title="Refresh List"
        icon={Icon.Repeat}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    );
  }

  return (
    <List
      navigationTitle={currentWindow?.title || window.title || "Browser Tabs"}
      isLoading={isLoading}
      filtering={false}
      {...search}
      searchBarPlaceholder="Search tab title or URL..."
    >
      {currentWindow &&
        renderWindowTabs(browser, currentWindow, search.searchText, (tab, showWorkspace) => (
          <List.Item
            key={tab.id}
            id={tab.id}
            {...getBrowserTabProps(browser, currentWindow, tab, showWorkspace)}
            actions={
              <ActionPanel>
                <Action
                  icon={Icon.ArrowRight}
                  title={tabActionTitle(browser, tab)}
                  onAction={() => switchBrowserTab(browser, currentWindow, tab)}
                />
                {renderRefreshAction()}
                {browser.engine === "firefox" && (
                  <FirefoxIntegrationAction
                    browserId={browser.id === "zen" ? "zen" : "firefox"}
                    appPath={browser.appPath}
                  />
                )}
              </ActionPanel>
            }
          />
        ))}
      <List.EmptyView
        {...tabsEmptyState(browser, currentWindow, errorMessage)}
        actions={
          <ActionPanel>
            {currentWindow && focusWindowAction(browser, currentWindow)}
            {renderRefreshAction()}
            {browser.engine === "firefox" && (
              <FirefoxIntegrationAction
                browserId={browser.id === "zen" ? "zen" : "firefox"}
                appPath={browser.appPath}
              />
            )}
          </ActionPanel>
        }
      />
    </List>
  );
}

/**
 * Displays browser windows or tabs based on the
 * number of currently available windows.
 *
 * - 0 windows: Show an empty state.
 * - 1 window: Display tabs directly.
 * - 2+ windows: Display windows with nested tabs.
 */
export function BrowserWindowsView({
  browser,
  initialSnapshot,
  initialPreview,
  searchOwner,
  initialSearchText = "",
}: {
  browser: BrowserConfig;
  initialSnapshot?: BrowserSnapshot;
  initialPreview?: BrowserWindow[];
  searchOwner?: Window;
  initialSearchText?: string;
}) {
  const search = useListSearch(remainingSearch(initialSearchText, [browser.appName]));
  const {
    data: windows = [],
    isLoading,
    error,
    revalidate,
    isPreview,
  } = useBrowserSnapshot(browser, initialSnapshot, initialPreview, searchOwner);
  const selectedItemId =
    initialPreview && !isPreview
      ? resolvePreviewSelection(search.selectedItemId, initialPreview, windows)
      : search.selectedItemId;
  useEffect(() => {
    if (selectedItemId !== search.selectedItemId) search.onSelectionChange(selectedItemId ?? null);
  }, [selectedItemId, search.selectedItemId, search.onSelectionChange]);
  const [showUnmatchedWindows, setShowUnmatchedWindows] = useState(false);
  const { primaryWindows, unmatchedWindows } = partitionBrowserWindows(windows);

  const query = search.searchText;
  const hasQuery = searchTerms(query).length > 0;
  const singleWindow =
    primaryWindows.length === 1 && !unmatchedWindows.length && !primaryWindows[0].windowOnlyPID
      ? primaryWindows[0]
      : undefined;
  const results = hasQuery && !singleWindow ? searchBrowserWindows(primaryWindows, browser.appName, query) : [];
  const matchingUnmatchedWindows = hasQuery
    ? [
        ...new Map(
          searchBrowserWindows(unmatchedWindows, browser.appName, query).map((result) => [
            result.window.id,
            result.window,
          ]),
        ).values(),
      ]
    : unmatchedWindows;

  useRaycastReappear(revalidate);
  const errorMessage = error ? (error instanceof Error ? error.message : String(error)) : "";

  function renderRefreshAction() {
    return (
      <Action
        title="Refresh List"
        icon={Icon.Repeat}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    );
  }

  function tabsAction(window: BrowserWindow) {
    return (
      <Action.Push
        icon={Icon.List}
        title="Show Tabs"
        target={
          <BrowserTabsView
            browser={browser}
            window={window}
            initialSearchText={remainingSearch(query, [browser.appName, window.title])}
          />
        }
      />
    );
  }

  function renderTab(window: BrowserWindow, tab: BrowserTab, showWorkspace = true) {
    const id = `tab:${window.id}:${tab.id}`;
    const props = getBrowserTabProps(browser, window, tab, showWorkspace);
    if (isPreview) return <List.Item key={id} id={id} {...props} />;
    return (
      <List.Item
        key={id}
        id={id}
        {...props}
        actions={
          <ActionPanel>
            <Action
              icon={Icon.ArrowRight}
              title={tabActionTitle(browser, tab)}
              onAction={() => switchBrowserTab(browser, window, tab)}
            />
            {!singleWindow && tabsAction(window)}
            {renderRefreshAction()}
            {browser.engine === "firefox" && (
              <FirefoxIntegrationAction
                browserId={browser.id === "zen" ? "zen" : "firefox"}
                appPath={browser.appPath}
              />
            )}
          </ActionPanel>
        }
      />
    );
  }

  function renderWindow(window: BrowserWindow, unmatched = false) {
    if (isPreview) {
      return (
        <List.Item
          key={window.id}
          id={`window:${window.id}`}
          title={window.title || "Untitled Window"}
          icon={Icon.Globe}
        />
      );
    }
    return (
      <List.Item
        key={`window:${window.id}`}
        id={`window:${window.id}`}
        icon={browser.appPath ? { fileIcon: browser.appPath } : Icon.Globe}
        title={window.title || "Untitled Window"}
        subtitle={
          window.windowOnlyPID
            ? window.noPublicTabs
              ? "No public tabs available"
              : "Allow Automation to browse tabs"
            : window.tabListUnavailable
              ? "Tab list unavailable"
              : `${window.tabs.length} ${window.tabs.length === 1 ? "tab" : "tabs"}`
        }
        accessories={getWindowAccessories(window)}
        actions={
          <ActionPanel>
            {focusWindowAction(browser, window) ?? tabsAction(window)}
            {unmatched && (
              <Action
                title="Hide Other Detected Windows"
                icon={Icon.List}
                onAction={() => setShowUnmatchedWindows(false)}
              />
            )}
            {renderRefreshAction()}
            {browser.engine === "firefox" && (
              <FirefoxIntegrationAction
                browserId={browser.id === "zen" ? "zen" : "firefox"}
                appPath={browser.appPath}
              />
            )}
          </ActionPanel>
        }
      />
    );
  }

  function renderContents() {
    if (singleWindow) {
      return renderWindowTabs(browser, singleWindow, query, (tab, showWorkspace) =>
        renderTab(singleWindow, tab, showWorkspace),
      );
    }
    if (!hasQuery) {
      if (browser.engine === "search") {
        const sections = workspaceSections(primaryWindows, true, renderTab);
        if (sections) return [...sections, ...primaryWindows.filter((w) => !w.tabs.length).map((w) => renderWindow(w))];
      }
      return primaryWindows.map((window) => renderWindow(window));
    }
    return results.map((result) => {
      if (result.kind === "tab") return renderTab(result.window, result.tab);
      return renderWindow(result.window);
    });
  }

  function renderUnmatchedWindows() {
    if (!matchingUnmatchedWindows.length) return null;
    if (showUnmatchedWindows) {
      return (
        <List.Section title="Other Detected Windows" subtitle="May already be listed above">
          {matchingUnmatchedWindows.map((window) => renderWindow(window, true))}
        </List.Section>
      );
    }
    return (
      <List.Item
        id="other-detected-windows"
        title="Other Detected Windows"
        icon={Icon.AppWindowList}
        subtitle={`${matchingUnmatchedWindows.length} windows may already be listed above`}
        actions={
          <ActionPanel>
            <Action
              title="Show Other Detected Windows"
              icon={Icon.List}
              onAction={() => setShowUnmatchedWindows(true)}
            />
            {renderRefreshAction()}
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      navigationTitle={browser.appName}
      {...search}
      selectedItemId={selectedItemId}
      searchBarPlaceholder={
        singleWindow ? "Search tabs or URLs..." : `Search ${browser.appName} windows, tabs or URLs...`
      }
      isLoading={isLoading}
      filtering={false}
    >
      {renderContents()}
      {renderUnmatchedWindows()}
      {!isPreview && (
        <List.EmptyView
          {...browserEmptyState(browser, singleWindow, hasQuery, errorMessage)}
          actions={
            <ActionPanel>
              {renderRefreshAction()}
              {browser.engine === "firefox" && (
                <FirefoxIntegrationAction
                  browserId={browser.id === "zen" ? "zen" : "firefox"}
                  appPath={browser.appPath}
                />
              )}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
