import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { ApplicationActions } from "./application-actions";
import { AppWindowsView, AXWindowsView } from "./app-windows";
import { getAppRow, type AppRowData, type AppRowTarget } from "./app-row";
import type { AppWindowEvidence } from "./app-window-evidence";
import { BrowserWindowsView } from "./browser-windows";
import { SearchIntegrationAction } from "./search-integration";
import { FirefoxIntegrationAction } from "./firefox-integration";
import { remainingSearch } from "./helpers/search";
import { ManageBrowserIntegrationsAction } from "./manage-zen-integration";
import { RefreshWindowsAction, type WindowActions } from "./window-actions";
import type { AppGroup } from "./windows";

interface PrimaryActionProps {
  app: AppGroup;
  target: AppRowTarget;
  data: AppRowData;
  actions: WindowActions;
  searchText: string;
}

export function AppTargetAction({ app, target, data, actions, searchText }: PrimaryActionProps) {
  const carriedSearch = searchText
    ? remainingSearch(searchText, [app.name, ...app.windows.map((window) => window.app)])
    : "";
  switch (target.kind) {
    case "application":
      return <Action icon={Icon.AppWindow} title={target.title} onAction={() => actions.activateApp(app)} />;
    case "browser": {
      const preview =
        target.snapshot.browser.engine === "search" && !target.snapshot.windows
          ? data.searchPreview?.filter((cached) =>
              app.windows.some((win) => win.pid === cached.pid && String(win.id) === cached.id),
            )
          : undefined;
      return (
        <Action.Push
          icon={Icon.Globe}
          title="Show Browser Tabs and Windows"
          target={
            <BrowserWindowsView
              browser={target.snapshot.browser}
              initialSnapshot={target.snapshot}
              initialPreview={preview}
              searchOwner={
                target.snapshot.browser.engine === "search" && app.windows.length === 1 ? app.windows[0] : undefined
              }
              initialSearchText={carriedSearch}
            />
          }
        />
      );
    }
    case "ax-window":
      return (
        <Action icon={Icon.AppWindow} title="Focus Window" onAction={() => actions.focusAXWindow(target.window)} />
      );
    case "ax-windows":
      return (
        <Action.Push
          icon={Icon.AppWindowList}
          title="Show Windows"
          target={
            <AXWindowsView
              revalidateOnMount={data.isFromCache || data.isLoading}
              app={app}
              windows={target.windows}
              onFocus={actions.focusAXWindow}
              onRefresh={actions.refresh}
              initialSearchText={carriedSearch}
            />
          }
        />
      );
    case "windows":
      return (
        <Action.Push
          icon={Icon.AppWindowList}
          title="Show Windows"
          target={
            <AppWindowsView
              revalidateOnMount={data.isFromCache}
              app={app}
              onFocus={actions.focusWindow}
              onRefresh={actions.refresh}
              initialSearchText={carriedSearch}
            />
          }
        />
      );
  }
}

export function AppListItem({
  app,
  data,
  evidence,
  actions,
  searchText,
  actionsEnabled,
}: {
  app: AppGroup;
  data: AppRowData;
  evidence?: AppWindowEvidence;
  actions: WindowActions;
  searchText: string;
  actionsEnabled: boolean;
}) {
  const row = getAppRow(app, data, evidence);
  return (
    <List.Item
      id={app.id}
      icon={app.bundlePath ? { fileIcon: app.bundlePath } : Icon.AppWindow}
      title={app.name}
      subtitle={row.subtitle}
      accessories={row.space ? [{ text: row.space }] : undefined}
      actions={
        actionsEnabled ? (
          <ActionPanel>
            <AppTargetAction app={app} target={row.target} data={data} actions={actions} searchText={searchText} />
            <RefreshWindowsAction onRefresh={actions.refresh} />
            {!data.isFromCache && app.instances?.length ? (
              <ApplicationActions name={app.name} instances={app.instances} onRefresh={actions.refresh} />
            ) : null}
            {row.browser?.engine === "firefox" && (
              <FirefoxIntegrationAction
                browserId={row.browser.id === "zen" ? "zen" : "firefox"}
                appPath={row.browser.appPath}
              />
            )}
            {row.browser?.engine === "search" && <SearchIntegrationAction />}
            <ManageBrowserIntegrationsAction />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
