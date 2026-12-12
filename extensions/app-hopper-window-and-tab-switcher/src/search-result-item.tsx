import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { AppListItem, AppTargetAction } from "./app-list-item";
import type { AppRowData } from "./app-row";
import { getAppWindowEvidence, type AppWindowEvidence } from "./app-window-evidence";
import { createBrowserSnapshot } from "./browsers/snapshot";
import { BrowserTabsView, switchBrowserTab } from "./browser-windows";
import type { BrowserWindow } from "./browsers/types";
import { getBrowserTabProps, tabActionTitle } from "./helpers/browser-tab-presentation";
import { remainingSearch } from "./helpers/search";
import type { StableResult } from "./helpers/use-stable-results";
import { getWindowAccessories } from "./helpers/window-presentation";
import { ManageBrowserIntegrationsAction } from "./manage-zen-integration";
import type { SearchResult } from "./search-results";
import { RefreshWindowsAction, type WindowActions } from "./window-actions";

type ContentResult = Exclude<SearchResult, { kind: "app" }>;
interface ResultProps {
  row: StableResult<SearchResult>;
  data: AppRowData;
  evidence?: AppWindowEvidence;
  actions: WindowActions;
  searchText: string;
  actionsEnabled: boolean;
}

function ContentPrimaryAction({ result, actions }: { result: ContentResult; actions: WindowActions }) {
  if (result.kind === "tab")
    return (
      <Action
        icon={Icon.ArrowRight}
        title={tabActionTitle(result.browser, result.tab)}
        onAction={() => switchBrowserTab(result.browser, result.window, result.tab)}
      />
    );
  if (result.kind === "ax-window")
    return <Action icon={Icon.AppWindow} title="Focus Window" onAction={() => actions.focusAXWindow(result.window)} />;
  return <Action icon={Icon.AppWindow} title="Focus Window" onAction={() => actions.focusWindow(result.window)} />;
}

function ContentNavigationActions({
  result,
  data,
  evidence: precomputedEvidence,
  actions,
  searchText,
}: Omit<ResultProps, "row" | "actionsEnabled"> & { result: ContentResult }) {
  const { app } = result;
  const props = { app, data, actions, searchText };
  const browser = result.kind === "ax-window" ? undefined : result.browser;
  if (browser) {
    const evidence = precomputedEvidence ?? getAppWindowEvidence(app, data);
    let window: BrowserWindow | undefined;
    if (result.kind === "tab") window = result.window;
    if (result.kind === "window") window = result.browserWindow;
    return (
      <>
        {window && (
          <Action.Push
            icon={Icon.List}
            title="Show Tabs"
            target={
              <BrowserTabsView
                browser={browser}
                window={window}
                initialSearchText={searchText ? remainingSearch(searchText, [app.name, window.title]) : ""}
              />
            }
          />
        )}
        <AppTargetAction
          {...props}
          target={{ kind: "browser", snapshot: evidence.browser?.snapshot ?? createBrowserSnapshot(browser) }}
        />
      </>
    );
  }
  if (result.kind === "ax-window") {
    const evidence = precomputedEvidence ?? getAppWindowEvidence(app, data);
    return <AppTargetAction {...props} target={{ kind: "ax-windows", windows: evidence.accessibility.windows }} />;
  }
  return <AppTargetAction {...props} target={{ kind: "windows" }} />;
}

function contentPresentation(result: ContentResult) {
  if (result.kind === "tab") {
    const props = getBrowserTabProps(result.browser, result.window, result.tab);
    return {
      ...props,
      accessories: [
        { text: result.browser.appName, tooltip: `Tab in ${result.browser.appName}` },
        ...(props.accessories ?? []),
      ],
    };
  }
  return {
    icon: result.app.bundlePath ? { fileIcon: result.app.bundlePath } : Icon.AppWindow,
    title: result.window.title || "Untitled Window",
    subtitle: result.app.name,
    accessories: getWindowAccessories(result.window),
  };
}

export function SearchResultItem(props: ResultProps) {
  const { row, data, evidence, actions, searchText, actionsEnabled } = props;
  const result = row.item;
  if (result.kind === "app")
    return (
      <AppListItem
        app={result.app}
        data={data}
        evidence={evidence}
        actions={actions}
        searchText={searchText}
        actionsEnabled={actionsEnabled}
      />
    );
  return (
    <List.Item
      id={result.id}
      {...contentPresentation(result)}
      actions={
        actionsEnabled ? (
          <ActionPanel>
            <ContentPrimaryAction result={result} actions={actions} />
            <ContentNavigationActions
              result={result}
              data={data}
              evidence={evidence}
              actions={actions}
              searchText={searchText}
            />
            <RefreshWindowsAction onRefresh={actions.refresh} />
            <ManageBrowserIntegrationsAction />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
