import {
  Action,
  ActionPanel,
  Application,
  closeMainWindow,
  Detail,
  environment,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, useFrecencySorting } from "@raycast/utils";
import { dirname } from "path";
import { Fragment, ReactElement, useMemo, useState } from "react";
import tildify from "tildify";
import { ProjectEntry } from "./types";
import {
  filterAndSortProjects,
  filterProjectsByTag,
  getDefaultStoragePath,
  getEditorAppNameShort,
  getProjectEntries,
  getProjectsGroupedByTag,
  getProjectsLocationPath,
  getProjectTags,
  isAppInstalled,
  isGitRepo,
  isRemoteProject,
  isWindows,
  isWindowsTerminalApp,
  openInWindowsTerminal,
  runEditorCLI,
} from "./utils";

type FrecencyReturnType<T extends { id: string }> = ReturnType<typeof useFrecencySorting<T>>;
type FrecencyUpdateType<T extends { id: string }> = Pick<FrecencyReturnType<T>, "visitItem" | "resetRanking">;

interface AppContext {
  vscodeApp: Application;
  vscodeAppNameShort: string;
  storagePath: string;
  terminalApp?: Application;
  terminalInstalled: boolean;
  gitClientApp?: Application;
  gitClientInstalled: boolean;
}

async function openTargetInEditor(vscodeApp: Application, target: string): Promise<void> {
  if (isRemoteProject(target)) {
    const flag = target.endsWith(".code-workspace") ? "--file-uri" : "--folder-uri";
    const ranCli = await runEditorCLI(vscodeApp, [flag, target]);
    if (!ranCli) {
      throw new Error(`Could not locate CLI for ${vscodeApp.name}`);
    }
    return;
  }

  const ranCli = await runEditorCLI(vscodeApp, [target]);
  if (!ranCli) {
    await open(target, vscodeApp);
  }
}

function getProjectsGroupedByTagAsElements(
  projectEntries: ProjectEntry[],
  updateFrecency: FrecencyUpdateType<ProjectEntry>,
  context: AppContext,
): ReactElement[] {
  const projectsGrouped = getProjectsGroupedByTag(projectEntries);
  const elements: ReactElement[] = [];
  projectsGrouped.forEach((value, key) => {
    elements.push(
      <List.Section key={key} title={key}>
        {value.map((project, index) => (
          <ProjectListItem
            key={project.rootPath + index}
            item={project}
            updateFrecency={updateFrecency}
            context={context}
          />
        ))}
      </List.Section>,
    );
  });
  return elements;
}

export default function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const { vscodeApp } = preferences;
  const defaultStoragePath = getDefaultStoragePath(vscodeApp);
  const { path: projectsLocationPath, error: projectsLocationError } = getProjectsLocationPath(
    preferences.projectManagerDataPath,
    defaultStoragePath,
  );

  if (!vscodeApp) {
    return (
      <ExtensionError
        detail={
          "Please configure the **Search Project Manager** Raycast extension " +
          "to choose which version of Visual Studio Code to use."
        }
        vscodeApp={vscodeApp}
        projectsLocationPath={projectsLocationPath}
        defaultStoragePath={defaultStoragePath}
        hasCustomLocation={Boolean(preferences.projectManagerDataPath)}
      />
    );
  }

  if (projectsLocationError) {
    return (
      <ExtensionError
        detail={
          "## Invalid Projects Location" +
          "\n\n```\n" +
          projectsLocationPath +
          "\n```\n\n" +
          "Please review the **Projects Location** setting in the extension configuration. " +
          "\n\n" +
          "This setting should only be set if Projects Location is also customized in the VS Code Project Manager extension settings."
        }
        vscodeApp={vscodeApp}
        projectsLocationPath={projectsLocationPath}
        defaultStoragePath={defaultStoragePath}
        hasCustomLocation={Boolean(preferences.projectManagerDataPath)}
      />
    );
  }

  const projectEntries = getProjectEntries(projectsLocationPath, {
    hideProjectsWithoutTag: preferences.hideProjectsWithoutTag,
    hideProjectsNotEnabled: preferences.hideProjectsNotEnabled,
  });

  if (projectEntries.length === 0) {
    return (
      <ExtensionError
        detail={
          "To use this extension, the VS Code Extension " +
          "[Project Manager](https://marketplace.visualstudio.com/items?itemName=alefragnani.project-manager) " +
          "is required and at least one project must be saved in the Project Manager."
        }
        vscodeApp={vscodeApp}
        projectsLocationPath={projectsLocationPath}
        defaultStoragePath={defaultStoragePath}
        hasCustomLocation={Boolean(preferences.projectManagerDataPath)}
      />
    );
  }

  const context: AppContext = {
    vscodeApp,
    vscodeAppNameShort: getEditorAppNameShort(vscodeApp),
    storagePath: projectsLocationPath,
    terminalApp: preferences.terminalApp,
    terminalInstalled: isAppInstalled(preferences.terminalApp),
    gitClientApp: preferences.gitClientApp,
    gitClientInstalled: isAppInstalled(preferences.gitClientApp),
  };

  return (
    <ProjectList
      projectEntries={projectEntries}
      groupProjectsByTag={preferences.groupProjectsByTag}
      context={context}
    />
  );
}

function ProjectList({
  projectEntries,
  groupProjectsByTag,
  context,
}: {
  projectEntries: ProjectEntry[];
  groupProjectsByTag: boolean;
  context: AppContext;
}) {
  const projectTags = useMemo(() => getProjectTags(projectEntries), [projectEntries]);
  const [selectedTag, setSelectedTag] = useState("");
  const [searchText, setSearchText] = useState("");

  const {
    data: sortedProjects,
    visitItem,
    resetRanking,
  } = useFrecencySorting(projectEntries, {
    key: (item: ProjectEntry) => item.rootPath,
    sortUnvisited: (a: ProjectEntry, b: ProjectEntry) => a.name.localeCompare(b.name),
  });

  const filteredProjects = useMemo(
    () => filterAndSortProjects(sortedProjects, searchText),
    [sortedProjects, searchText],
  );

  const updateFrecency = { visitItem, resetRanking };
  const elements: ReactElement[] = [];

  if (groupProjectsByTag && !selectedTag) {
    elements.push(...getProjectsGroupedByTagAsElements(filteredProjects, updateFrecency, context));
  } else {
    filterProjectsByTag(filteredProjects, selectedTag).forEach((project, index) => {
      elements.push(
        <ProjectListItem
          key={project.rootPath + index}
          item={project}
          updateFrecency={updateFrecency}
          context={context}
        />,
      );
    });
  }

  return (
    <List
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search projects ..."
      searchBarAccessory={
        projectTags.length ? (
          <List.Dropdown tooltip="Tags filter" onChange={setSelectedTag} defaultValue="">
            <List.Dropdown.Section>
              <List.Dropdown.Item key="0" title="All Tags" value="" />
            </List.Dropdown.Section>
            <List.Dropdown.Section title="Tags">
              {projectTags.map((tag, tagIndex) => (
                <List.Dropdown.Item key={"tag-" + tagIndex} title={tag} value={tag} />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : null
      }
    >
      <Fragment>{elements}</Fragment>
    </List>
  );
}

function ProjectListItem({
  item,
  updateFrecency,
  context,
}: {
  item: ProjectEntry;
  updateFrecency: FrecencyUpdateType<ProjectEntry>;
  context: AppContext;
}) {
  const { name, rootPath, tags } = item;
  const { visitItem, resetRanking } = updateFrecency;
  const {
    vscodeApp,
    vscodeAppNameShort,
    storagePath,
    terminalApp,
    terminalInstalled,
    gitClientApp,
    gitClientInstalled,
  } = context;
  const path = rootPath;
  const prettyPath = tildify(path);
  const subtitle = dirname(prettyPath);

  return (
    <List.Item
      title={name}
      subtitle={subtitle}
      icon={{ fileIcon: path }}
      keywords={tags}
      accessories={[{ text: tags?.join(", ") }]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {isRemoteProject(path) || isWindows ? (
              <Action
                title={
                  isRemoteProject(path)
                    ? `Open in ${vscodeApp.name} (Remote)`
                    : `Open in ${vscodeAppNameShort || vscodeApp.name}`
                }
                icon={{ fileIcon: vscodeApp.path }}
                onAction={async () => {
                  try {
                    await openTargetInEditor(vscodeApp, path);
                    visitItem(item);
                    await closeMainWindow();
                  } catch (error) {
                    await showFailureToast(error, { title: `Failed to open in ${vscodeApp.name}` });
                  }
                }}
              />
            ) : (
              <Action.Open
                title={`Open in ${vscodeAppNameShort || vscodeApp.name}`}
                icon={{ fileIcon: vscodeApp.path }}
                target={path}
                application={vscodeApp}
                onOpen={() => visitItem(item)}
              />
            )}
            {terminalInstalled &&
              terminalApp &&
              (isWindows && isWindowsTerminalApp(terminalApp) ? (
                <Action
                  title="Open in Terminal"
                  key="terminal"
                  icon={{ fileIcon: terminalApp.path }}
                  shortcut={{
                    macOS: { modifiers: ["cmd"], key: "t" },
                    Windows: { modifiers: ["ctrl"], key: "t" },
                  }}
                  onAction={async () => {
                    try {
                      await openInWindowsTerminal(terminalApp, path);
                      visitItem(item);
                      await closeMainWindow();
                    } catch (error) {
                      await showFailureToast(error, { title: "Failed to open in Terminal" });
                    }
                  }}
                />
              ) : (
                <Action.Open
                  title="Open in Terminal"
                  key="terminal"
                  icon={{ fileIcon: terminalApp.path }}
                  shortcut={{
                    macOS: { modifiers: ["cmd"], key: "t" },
                    Windows: { modifiers: ["ctrl"], key: "t" },
                  }}
                  target={path}
                  application={terminalApp}
                  onOpen={() => visitItem(item)}
                />
              ))}
            {gitClientInstalled && gitClientApp && isGitRepo(path) && (
              <Action.Open
                title="Open in Git Client"
                key="git-client"
                icon={{ fileIcon: gitClientApp.path }}
                shortcut={{
                  macOS: { modifiers: ["cmd"], key: "g" },
                  Windows: { modifiers: ["ctrl"], key: "g" },
                }}
                target={path}
                application={gitClientApp}
                onOpen={() => visitItem(item)}
              />
            )}
            <Action.ShowInFinder path={path} />
            <Action.OpenWith path={path} shortcut={Keyboard.Shortcut.Common.OpenWith} onOpen={() => visitItem(item)} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Name" content={name} shortcut={Keyboard.Shortcut.Common.CopyName} />
            <Action.CopyToClipboard
              title="Copy Path"
              content={prettyPath}
              shortcut={Keyboard.Shortcut.Common.CopyPath}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Reset Project Ranking"
              icon={Icon.ArrowCounterClockwise}
              onAction={() => resetRanking(item)}
            />
            <Action.Trash paths={[path]} shortcut={Keyboard.Shortcut.Common.Remove} />
          </ActionPanel.Section>
          <DevelopmentActionSection storagePath={storagePath} vscodeApp={vscodeApp} />
        </ActionPanel>
      }
    />
  );
}

function ExtensionError({
  detail,
  vscodeApp,
  projectsLocationPath,
  defaultStoragePath,
  hasCustomLocation,
}: {
  detail: string;
  vscodeApp?: Application;
  projectsLocationPath: string;
  defaultStoragePath: string;
  hasCustomLocation: boolean;
}) {
  return (
    <Detail
      markdown={detail}
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="VS Code App" text={vscodeApp?.name || "(unset)"} />
          <Detail.Metadata.Label
            title={`Projects Location${hasCustomLocation ? "" : " (Default)"}`}
            text={tildify(projectsLocationPath || defaultStoragePath)}
          />
        </Detail.Metadata>
      }
    />
  );
}

function DevelopmentActionSection({ storagePath, vscodeApp }: { storagePath: string; vscodeApp: Application }) {
  return environment.isDevelopment ? (
    <ActionPanel.Section title="Development">
      {isWindows ? (
        <Action
          title="Open Projects.json File in Code"
          icon="command-icon.png"
          onAction={async () => {
            try {
              await openTargetInEditor(vscodeApp, storagePath);
              await closeMainWindow();
            } catch (error) {
              await showFailureToast(error, { title: `Failed to open in ${vscodeApp.name}` });
            }
          }}
        />
      ) : (
        <Action.Open
          title="Open Projects.json File in Code"
          icon="command-icon.png"
          target={storagePath}
          application={vscodeApp}
        />
      )}
      <Action.ShowInFinder
        title={isWindows ? "Show Projects.json File in File Explorer" : "Show Projects.json File in Finder"}
        path={storagePath}
      />
      <Action.CopyToClipboard title="Copy Projects.json File Path" content={storagePath} />
    </ActionPanel.Section>
  ) : null;
}
