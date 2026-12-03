import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  closeMainWindow,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  showInFinder,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { checkDirectory, loadProjects } from "./lib/data";
import { openRemoteProject } from "./lib/cli";
import { groupTitles, ideURL, searchProjects, type Project } from "./lib/projects";

async function openRemote(path: string) {
  try {
    await openRemoteProject(path);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open SSH Project" });
    return;
  }
  await closeMainWindow();
}

async function openDirectory(path: string, target: "ide" | "finder") {
  try {
    await checkDirectory(path);
  } catch (error) {
    await showFailureToast(error, { title: "Project Folder Unavailable" });
    return;
  }
  try {
    if (target === "ide") await open(ideURL(path));
    else await showInFinder(path);
  } catch (error) {
    await showFailureToast(error, {
      title: target === "ide" ? "Could Not Open BaoCode IDE" : "Could Not Show in Finder",
      message:
        target === "ide"
          ? "Install and launch BaoCode once, then try again."
          : "Check the folder and its permissions in Finder, then try again.",
    });
    return;
  }
  await closeMainWindow();
}

export default function SearchProjects() {
  const { dataDirectory } = getPreferenceValues<Preferences>();
  const [query, setQuery] = useState("");
  const {
    data: projects = [],
    error,
    isLoading,
    revalidate,
  } = usePromise(loadProjects, [dataDirectory], {
    // Report failures in the list and keep the refresh and settings actions available.
    onError: () => {},
  });

  const visible = error ? [] : searchProjects(projects, query);
  const commonActions = (
    <ActionPanel.Section>
      <Action
        title="Refresh Projects"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
      <Action title="Configure Data Directory" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );
  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search by project name, host, or path…"
    >
      {!isLoading && visible.length === 0 && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Folder}
          title={
            error ? "Could Not Load BaoCode Projects" : projects.length ? "No Matching Projects" : "No Saved Projects"
          }
          description={
            error?.message ??
            (projects.length
              ? "Try a different project name, host, or path."
              : "Open a folder in BaoCode, then refresh this list. If you use a custom data directory, check the extension settings.")
          }
          actions={<ActionPanel>{commonActions}</ActionPanel>}
        />
      )}
      {(Object.keys(groupTitles) as Project["group"][]).map((group) => {
        const items = visible.filter((p) => p.group === group);
        return (
          items.length > 0 && (
            <List.Section key={group} title={groupTitles[group]}>
              {items.map(({ path, name, ssh }) => (
                <List.Item
                  key={path}
                  id={path}
                  icon={ssh ? Icon.Network : Icon.Folder}
                  title={name}
                  subtitle={path}
                  accessories={ssh ? [{ tag: `SSH: ${ssh.label}` }] : undefined}
                  actions={
                    <ActionPanel>
                      <Action
                        title={ssh ? "Open SSH Project in BaoCode" : "Open in BaoCode"}
                        icon="baocode.png"
                        onAction={() => (ssh ? openRemote(path) : openDirectory(path, "ide"))}
                      />
                      {!ssh && (
                        <Action
                          title="Show in Finder"
                          icon={Icon.Finder}
                          onAction={() => openDirectory(path, "finder")}
                        />
                      )}
                      <Action.CopyToClipboard
                        title={ssh ? "Copy SSH Location" : "Copy Path"}
                        content={path}
                        shortcut={Keyboard.Shortcut.Common.CopyPath}
                      />
                      {commonActions}
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )
        );
      })}
    </List>
  );
}
