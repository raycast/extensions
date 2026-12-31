import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { getRunningApp, launchApp, listApps, quitApp, restartApp } from "../services/apps";
import { getApi } from "../preferences";
import type { BusyApp } from "../types/schemas";
import { PreferencesAction, RefreshAction, runAction } from "./actions";
import { ErrorView } from "./error-view";
import { useCachedDevice, useDevice } from "./use-device";

/**
 * `launch` closes Raycast after an app starts. `manage` stays open and adds
 * details, quit, and restart.
 */
export function AppList({ mode }: { mode: "launch" | "manage" }) {
  const apps = useCachedDevice(listApps);
  const running = useDevice(getRunningApp);
  const isManaging = mode === "manage";

  function refresh() {
    apps.revalidate();
    running.revalidate();
  }

  async function run(options: Parameters<typeof runAction>[0]) {
    await runAction(options);
    running.revalidate();
  }

  const launch = (app: BusyApp) =>
    run({
      progress: `Launching ${app.name}`,
      success: `Launched ${app.name}`,
      work: () => launchApp(getApi(), app),
      close: !isManaging,
    });
  const quit = (app: BusyApp) =>
    run({
      progress: "Quitting app",
      success: running.error ? "Quit the running app" : `Quit ${app.name}`,
      nothingToDo: `${app.name} was not running`,
      work: () => quitApp(getApi(), app.id),
    });
  const restart = (app: BusyApp) =>
    run({
      progress: `Restarting ${app.name}`,
      success: `Restarted ${app.name}`,
      work: () => restartApp(getApi(), app),
    });

  const needsUser = apps.error?.kind === "unsupported" || apps.error?.needsPreferences;
  const visible = needsUser ? [] : (apps.data ?? []);
  const isStale = Boolean(apps.error) && visible.length > 0;
  const sorted = [...visible].sort((a, b) => Number(b.id === running.data) - Number(a.id === running.data));

  return (
    <List
      isLoading={apps.isLoading || running.isLoading}
      isShowingDetail={isManaging && visible.length > 0}
      searchBarPlaceholder="Search BUSY Bar apps"
    >
      {visible.length === 0 && apps.error && !apps.isLoading ? (
        <ErrorView error={apps.error} onRetry={refresh} />
      ) : (
        <List.EmptyView
          icon={Icon.AppWindowGrid3x3}
          title={apps.isLoading ? "Loading Apps" : "No Apps Found"}
          description={apps.isLoading ? undefined : "Install apps from the BUSY Bar Apps Catalog."}
          actions={
            <ActionPanel>
              <RefreshAction onRefresh={refresh} />
              <Action.OpenInBrowser
                title="Open Apps Catalog Guide"
                url="https://docs.busy.app/bar/apps-and-integrations/apps-catalog"
              />
            </ActionPanel>
          }
        />
      )}
      <List.Section
        title={isStale ? "Last Known Apps" : "Installed Apps"}
        subtitle={isStale ? apps.error?.title : undefined}
      >
        {sorted.map((app) => {
          const isRunning = !running.error && app.id === running.data;
          const launchAction = <Action key="launch" title="Launch App" icon={Icon.Play} onAction={() => launch(app)} />;
          const restartAction = (
            <Action
              key="restart"
              title="Restart App"
              icon={Icon.RotateClockwise}
              shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
              onAction={() => restart(app)}
            />
          );
          const quitAction = (
            <Action
              key="quit"
              title={running.error ? "Quit Running App" : "Quit App"}
              icon={Icon.Stop}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => quit(app)}
            />
          );
          return (
            <List.Item
              key={app.id}
              icon={isRunning ? { source: Icon.CircleFilled, tintColor: Color.Green } : Icon.AppWindow}
              title={app.name}
              subtitle={isManaging ? undefined : app.description}
              keywords={[app.id, ...app.id.split("."), app.author]}
              accessories={[
                ...(isRunning ? [{ tag: { value: "Running", color: Color.Green } }] : []),
                ...(isManaging ? [] : [{ text: `v${app.version}` }]),
              ]}
              detail={isManaging ? <AppDetail app={app} state={getState(app, running)} /> : undefined}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title={app.name}>
                    {!isRunning && launchAction}
                    {running.error && [restartAction, quitAction]}
                    {isRunning && (isManaging ? [quitAction, restartAction] : [restartAction, quitAction])}
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action.CopyToClipboard
                      title="Copy App ID"
                      content={app.id}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <RefreshAction onRefresh={refresh} />
                    <PreferencesAction />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

function getState(app: BusyApp, running: { data?: string | null; error?: unknown }): string {
  if (running.error) return "Unknown";
  if (running.data === undefined) return "Checking…";
  return app.id === running.data ? "Running" : "Not Running";
}

function AppDetail({ app, state }: { app: BusyApp; state: string }) {
  return (
    <List.Item.Detail
      markdown={app.description}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="State" text={state} />
          <List.Item.Detail.Metadata.Label title="Version" text={app.version} />
          <List.Item.Detail.Metadata.Label title="Author" text={app.author || "Unknown"} />
          <List.Item.Detail.Metadata.Label title="Minimum API" text={app.api_version} />
          <List.Item.Detail.Metadata.Label title="App ID" text={app.id} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
