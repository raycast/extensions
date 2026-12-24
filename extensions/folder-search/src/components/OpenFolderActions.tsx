import { Action, closeMainWindow, getPreferenceValues, Icon, popToRoot } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { SpotlightSearchPreferences } from "../types";
import { openInCurrentFinderTab, openNewFinderTab } from "../utils";

const run = promisify(execFile);

export function OpenFolderActions({ path, onOpen }: { path: string; onOpen?: () => void }) {
  const { openBehaviour } = getPreferenceValues<SpotlightSearchPreferences>();
  const actions = [
    {
      id: "system",
      title: "Open in Default File Manager",
      icon: Icon.Folder,
      open: () => run("/usr/bin/open", [path]),
    },
    {
      id: "background",
      title: "Open in Background",
      icon: Icon.AppWindow,
      open: () => run("/usr/bin/open", ["-g", path]),
    },
    {
      id: "newWindow",
      title: "Open in New Finder Window",
      icon: Icon.Finder,
      open: () => run("/usr/bin/open", ["-b", "com.apple.finder", path]),
    },
    { id: "newTab", title: "Open in New Finder Tab", icon: Icon.Finder, open: () => openNewFinderTab(path) },
    {
      id: "currentTab",
      title: "Open in Current Finder Tab",
      icon: Icon.AppWindow,
      open: () => openInCurrentFinderTab(path),
    },
  ];
  const primary = actions.findIndex((action) => action.id === openBehaviour);
  if (primary > 0) actions.unshift(...actions.splice(primary, 1));

  return (
    <>
      {actions.map((action) => (
        <Action
          key={action.id}
          title={action.title}
          icon={action.icon}
          onAction={async () => {
            try {
              await closeMainWindow();
              await action.open();
              onOpen?.();
              await popToRoot({ clearSearchBar: true });
            } catch (error) {
              await showFailureToast(error, { title: "Could not open folder" });
            }
          }}
        />
      ))}
    </>
  );
}
