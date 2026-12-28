import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  clearSearchBar,
  confirmAlert,
  getPreferenceValues,
  Icon,
  List,
  popToRoot,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { createDeeplink, DeeplinkType } from "@raycast/utils";
import { listRunningApps, quitApp, QuitResult, restartApp, RunningApp } from "./apps";

const QUIT_ALL_ID = "quit-all";

type LaunchContext = { appName: string; appPath?: string; action: string /* quit | restart */ };

type CommandProps = {
  launchContext?: LaunchContext;
};

function getQuickLinkForApp(app: RunningApp, action: "quit" | "restart"): string {
  return createDeeplink({
    type: DeeplinkType.Extension,
    command: "index",
    context: { appName: app.name, appPath: app.path, action },
  });
}

function failureMessage(result: QuitResult | undefined): string {
  return result === "timeout"
    ? "It is still running. It may be asking you to save or confirm."
    : "Something went wrong. Try again.";
}

export default function Command({ launchContext }: CommandProps) {
  if (launchContext?.appName && launchContext.action) {
    return <QuicklinkAction context={launchContext} />;
  }
  return <AppList />;
}

/** Runs a quit or restart quicklink, then closes Raycast with a HUD. */
function QuicklinkAction({ context }: { context: LaunchContext }) {
  const verb = context.action === "restart" ? "Restarting" : "Quitting";

  useEffect(() => {
    const app = { name: context.appName, path: context.appPath };
    const run = async () => {
      try {
        if (context.action === "restart") {
          const result = await restartApp(app);
          await showHUD(result === "timeout" ? `Couldn't restart ${app.name}` : `Restarted ${app.name}`);
        } else {
          const result = await quitApp(app);
          await showHUD(
            result === "quit"
              ? `Quit ${app.name}`
              : result === "not-running"
                ? `${app.name} isn't running`
                : `Couldn't quit ${app.name}`,
          );
        }
      } catch {
        await showHUD(`Couldn't ${context.action} ${app.name}`);
      }
    };
    void run();
  }, []);

  return <List isLoading searchBarPlaceholder={`${verb} ${context.appName}…`} />;
}

function AppList() {
  const preferences = getPreferenceValues<Preferences.Index>();
  const [apps, setApps] = useState<RunningApp[]>([]);
  // Paths removed optimistically while their quit is in flight. Removing a path from this
  // set puts the row back at its original position.
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;

  const visibleApps = apps.filter((app) => !pending.has(app.path));

  useEffect(() => {
    const load = async () => {
      try {
        const excluded = new Set(
          (preferences.excludeApplications ?? "")
            .split(",")
            .map((name) => name.trim().toLowerCase())
            .filter(Boolean),
        );
        const running = (await listRunningApps()).filter((app) => {
          const fileName =
            app.path
              .split("/")
              .pop()
              ?.replace(/\.app$/, "") ?? "";
          return !excluded.has(app.name.toLowerCase()) && !excluded.has(fileName.toLowerCase());
        });
        setApps(running);
        if (running[0]) {
          setSelectedId(running[0].path);
        }
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Couldn't load applications",
          message: error instanceof Error ? error.message : undefined,
        });
      } finally {
        setIsLoading(false);
      }
    };
    void load();
  }, []);

  /** Hides rows right away and moves the selection off them, to the next row that stays. */
  function hide(paths: string[]) {
    const hiding = new Set(paths);
    const current = selectedIdRef.current;
    if (current && hiding.has(current)) {
      const index = visibleApps.findIndex((app) => app.path === current);
      const remaining = visibleApps.filter((app) => !hiding.has(app.path));
      const next = visibleApps.slice(index + 1).find((app) => !hiding.has(app.path)) ?? remaining[remaining.length - 1];
      setSelectedId(next?.path ?? (preferences.showQuitAllApplications ? QUIT_ALL_ID : null));
    }
    setPending((prev) => new Set([...prev, ...paths]));
  }

  /** Ends the optimistic state: quit apps leave the list, failed apps come back. */
  function settle(quitPaths: string[], failedPaths: string[]) {
    const quit = new Set(quitPaths);
    setApps((prev) => prev.filter((app) => !quit.has(app.path)));
    setPending((prev) => {
      const next = new Set(prev);
      for (const path of [...quitPaths, ...failedPaths]) next.delete(path);
      return next;
    });
  }

  async function quit(app: RunningApp, options: { force?: boolean } = {}) {
    hide([app.path]);
    if (searchText) {
      clearSearchBar();
    }

    let result: QuitResult | undefined;
    try {
      result = await quitApp(app, options);
    } catch {
      result = undefined;
    }

    if (result === "quit" || result === "not-running") {
      settle([app.path], []);
      await showToast({ style: Toast.Style.Success, title: `Quit ${app.name}` });
      return;
    }

    settle([], [app.path]);
    await showToast({
      style: Toast.Style.Failure,
      title: `Couldn't quit ${app.name}`,
      message: failureMessage(result),
      primaryAction: options.force
        ? undefined
        : {
            title: "Force Quit",
            onAction: (toast) => {
              void toast.hide();
              void forceQuit(app);
            },
          },
    });
  }

  /** Force quit discards unsaved changes, so ask first. */
  async function forceQuit(app: RunningApp) {
    const confirmed = await confirmAlert({
      title: `Force quit ${app.name}?`,
      message: "You will lose any unsaved changes.",
      icon: { fileIcon: app.path },
      primaryAction: { title: "Force Quit", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) {
      await quit(app, { force: true });
    }
  }

  async function quitAll() {
    const targets = visibleApps;
    if (targets.length === 0) {
      return;
    }
    hide(targets.map((app) => app.path));
    if (searchText) {
      clearSearchBar();
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: `Quitting ${targets.length} applications` });
    const results = await Promise.all(
      targets.map((app) =>
        quitApp(app).then(
          (result) => ({ app, ok: result !== "timeout" }),
          () => ({ app, ok: false }),
        ),
      ),
    );

    const quit = results.filter((r) => r.ok).map((r) => r.app);
    const failed = results.filter((r) => !r.ok).map((r) => r.app);
    settle(
      quit.map((app) => app.path),
      failed.map((app) => app.path),
    );

    if (failed.length === 0) {
      toast.style = Toast.Style.Success;
      toast.title = `Quit ${quit.length} applications`;
      await popToRoot({ clearSearchBar: true });
    } else {
      toast.style = Toast.Style.Failure;
      toast.title = `Couldn't quit ${failed.length} of ${targets.length} applications`;
      toast.message = failed.map((app) => app.name).join(", ");
    }
  }

  async function restart(app: RunningApp) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Restarting ${app.name}` });
    try {
      const result = await restartApp(app);
      if (result === "timeout") {
        toast.style = Toast.Style.Failure;
        toast.title = `Couldn't restart ${app.name}`;
        toast.message = failureMessage(result);
      } else {
        toast.style = Toast.Style.Success;
        toast.title = `Restarted ${app.name}`;
      }
    } catch {
      toast.style = Toast.Style.Failure;
      toast.title = `Couldn't restart ${app.name}`;
      toast.message = failureMessage(undefined);
    }
  }

  // Two running apps can share a name (e.g. a release and a beta build). Show the folder
  // they run from so the user can tell them apart.
  const nameCounts = new Map<string, number>();
  for (const app of visibleApps) nameCounts.set(app.name, (nameCounts.get(app.name) ?? 0) + 1);

  return (
    <List
      isLoading={isLoading}
      selectedItemId={selectedId ?? undefined}
      filtering={true}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      onSelectionChange={(id) => setSelectedId(id)}
    >
      {preferences.showQuitAllApplications && visibleApps.length > 0 && (
        <List.Item
          id={QUIT_ALL_ID}
          title="Quit All Applications"
          icon={Icon.XMarkCircle}
          actions={
            <ActionPanel>
              <Action title="Quit All" icon={Icon.XMarkCircle} onAction={quitAll} />
            </ActionPanel>
          }
        />
      )}
      {visibleApps.map((app) => (
        <List.Item
          key={app.path}
          id={app.path}
          title={app.name}
          subtitle={(nameCounts.get(app.name) ?? 0) > 1 ? app.path.replace(/\/[^/]+$/, "") : undefined}
          icon={{ fileIcon: app.path }}
          actions={
            <ActionPanel>
              <Action title="Quit" icon={Icon.XMarkCircle} onAction={() => quit(app)} />
              <Action title="Restart" icon={Icon.RotateClockwise} onAction={() => restart(app)} />
              <Action
                title="Force Quit"
                icon={Icon.ExclamationMark}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["cmd", "opt"], key: "q" }}
                onAction={() => forceQuit(app)}
              />
              <ActionPanel.Section>
                <Action.CreateQuicklink
                  title="Create Quit Quicklink"
                  quicklink={{ link: getQuickLinkForApp(app, "quit"), name: `Quit ${app.name}` }}
                />
                <Action.CreateQuicklink
                  title="Create Restart Quicklink"
                  quicklink={{ link: getQuickLinkForApp(app, "restart"), name: `Restart ${app.name}` }}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
