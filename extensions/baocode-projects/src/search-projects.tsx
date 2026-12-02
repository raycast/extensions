import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  Toast,
  closeMainWindow,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  showInFinder,
  showToast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { checkDirectory, loadProjects } from "./lib/data";
import { openRemoteProject } from "./lib/cli";
import { groupTitles, ideURL, searchProjects, type Project } from "./lib/projects";

async function openRemote(path: string) {
  try {
    await openRemoteProject(path);
    await closeMainWindow();
  } catch (error) {
    await showToast(
      Toast.Style.Failure,
      "Could Not Open SSH Project",
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function openDirectory(path: string, target: "ide" | "finder") {
  try {
    await checkDirectory(path);
  } catch (error) {
    await showToast(
      Toast.Style.Failure,
      "Project Folder Unavailable",
      String(error instanceof Error ? error.message : error),
    );
    return;
  }
  try {
    if (target === "ide") await open(ideURL(path));
    else await showInFinder(path);
  } catch {
    await showToast(
      Toast.Style.Failure,
      target === "ide" ? "Could Not Open BaoCode IDE" : "Could Not Show in Finder",
      target === "ide"
        ? "Install and launch BaoCode once, then try again."
        : "Check the folder and its permissions in Finder, then try again.",
    );
    return;
  }
  await closeMainWindow();
}

export default function SearchProjects() {
  const { dataDirectory } = getPreferenceValues<{ dataDirectory?: string }>();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ projects: Project[]; error?: string }>();
  const [query, setQuery] = useState("");

  useEffect(() => {
    let active = true;
    setState(undefined);
    loadProjects(dataDirectory).then(
      (projects) => {
        if (active) setState({ projects });
      },
      (error: unknown) => {
        if (active)
          setState({
            projects: [],
            error: error instanceof Error ? error.message : String(error),
          });
      },
    );
    return () => {
      active = false;
    };
  }, [dataDirectory, revision]);

  const visible = searchProjects(state?.projects ?? [], query);
  const commonActions = (
    <ActionPanel.Section>
      <Action
        title="Refresh Projects"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => setRevision((n) => n + 1)}
      />
      <Action title="Configure Data Directory" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );
  return (
    <List
      isLoading={!state}
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search by project name, host, or path…"
    >
      {visible.length === 0 && (
        <List.EmptyView
          icon={state?.error ? Icon.Warning : Icon.Folder}
          title={
            !state
              ? "Loading Projects…"
              : state.error
                ? "Could Not Load BaoCode Projects"
                : state.projects.length
                  ? "No Matching Projects"
                  : "No Saved Projects"
          }
          description={
            state?.error ??
            (state &&
              (state.projects.length
                ? "Try a different project name, host, or path."
                : "Open a folder in BaoCode, then refresh this list. If you use a custom data directory, check the extension settings."))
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
