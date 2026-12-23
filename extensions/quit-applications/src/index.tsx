import React, { useEffect, useState } from "react";
import {
  ActionPanel,
  List,
  Action,
  showToast,
  Toast,
  clearSearchBar,
  getPreferenceValues,
  Icon,
  popToRoot,
} from "@raycast/api";
import { createDeeplink, DeeplinkType } from "@raycast/utils";
import { listRunningApps, quitApp, restartApp } from "./apps";

type RunningApp = {
  name: string;
  path?: string;
};

async function quitAppWithToast(app: RunningApp): Promise<boolean> {
  try {
    if ((await quitApp(app)) === "timeout") {
      throw new Error("Application did not quit before the timeout");
    }
    showToast({
      style: Toast.Style.Success,
      title: `Quit ${app.name}`,
    });
    return true;
  } catch {
    showToast({
      style: Toast.Style.Failure,
      title: `Unable to quit ${app.name}`,
    });
    return false;
  }
}

async function restartAppWithToast(app: RunningApp): Promise<boolean> {
  try {
    if ((await restartApp(app)) === "timeout") {
      throw new Error("Application did not quit before the timeout");
    }
    showToast({
      style: Toast.Style.Success,
      title: `Restarted ${app.name}`,
    });
    return true;
  } catch {
    showToast({
      style: Toast.Style.Failure,
      title: `Unable to restart ${app.name}`,
    });
    return false;
  }
}

function getQuickLinkForApp(app: Required<RunningApp>, action: string): string {
  return createDeeplink({
    type: DeeplinkType.Extension,
    command: "index",
    context: { appName: app.name, appPath: app.path, action },
  });
}

type CommandProps = {
  launchContext?: { appName: string; appPath?: string; action: string /* quit | restart */ };
};

export default function Command({ launchContext }: CommandProps) {
  const preferences = getPreferenceValues();
  const [apps, setApps] = useState<
    {
      name: string;
      path: string;
    }[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  useEffect(() => {
    if (launchContext && launchContext.appName && launchContext.action) {
      const { appName, appPath, action } = launchContext;
      const app = { name: appName, path: appPath };

      if (action === "quit") {
        void quitAppWithToast(app);
      } else if (action === "restart") {
        void restartAppWithToast(app);
      }
      return;
    }

    const loadApps = async () => {
      try {
        const mappedApps = await listRunningApps();

        const excludedNames = preferences.excludeApplications
          ? preferences.excludeApplications.split(",").map((name: string) => name.trim().toLowerCase())
          : [];

        const filteredApps = mappedApps.filter((app) => !excludedNames.includes(app.name.toLowerCase()));

        const uniqueApps: { name: string; path: string }[] = [];
        const seenPaths = new Set<string>();

        for (const app of filteredApps) {
          if (!seenPaths.has(app.path)) {
            seenPaths.add(app.path);
            uniqueApps.push(app);
          }
        }

        setApps(uniqueApps);

        if (uniqueApps && uniqueApps[0]) {
          setSelectedId(uniqueApps[0].path);
        }
      } catch (error) {
        showToast({
          style: Toast.Style.Failure,
          title: "Unable to load applications",
          message: error instanceof Error ? error.message : "Unknown error",
        });
      } finally {
        setIsLoading(false);
      }
    };

    void loadApps();
  }, []);

  return (
    <List
      isLoading={isLoading}
      selectedItemId={selectedId ?? undefined}
      filtering={true}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      onSelectionChange={(id) => setSelectedId(id)}
    >
      {preferences.showQuitAllApplications && (
        <List.Item
          title="Quit All Applications"
          icon={Icon.XMarkCircle}
          actions={
            <ActionPanel>
              <Action
                title="Quit All"
                onAction={async () => {
                  let remainingApps = [...apps];

                  // Excluded apps were already removed from `apps` at load time (loadApps),
                  // so every entry here is safe to quit.
                  for (const app of apps) {
                    const success = await quitAppWithToast(app);

                    if (success) {
                      remainingApps = remainingApps.filter((a) => a.path !== app.path);
                    }
                  }

                  setApps(remainingApps);

                  if (searchText) {
                    clearSearchBar();
                  }

                  if (remainingApps.length == 0) {
                    popToRoot({ clearSearchBar: true });
                  }
                }}
              />
            </ActionPanel>
          }
        />
      )}
      {apps.map((app) => (
        <List.Item
          title={app.name}
          key={app.path}
          id={app.path}
          icon={{ fileIcon: app.path }}
          actions={
            <ActionPanel>
              <Action
                title="Quit"
                onAction={async () => {
                  const success = await quitAppWithToast(app);

                  if (success) {
                    setApps((prev) => prev.filter((a) => a.path !== app.path));
                  }

                  if (searchText) {
                    clearSearchBar();
                  }
                }}
              />
              <Action
                title="Restart"
                onAction={async () => {
                  await restartAppWithToast(app);
                }}
              />
              <Action.CreateQuicklink
                title="Create Quit Quicklink"
                quicklink={{ link: getQuickLinkForApp(app, "quit"), name: `Quit ${app.name}` }}
              />
              <Action.CreateQuicklink
                title="Create Restart Quicklink"
                quicklink={{ link: getQuickLinkForApp(app, "restart"), name: `Restart ${app.name}` }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
