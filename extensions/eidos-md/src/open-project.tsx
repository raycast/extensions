// Open Project (Raycast Extension REQ1, REQ2): the projects and workspaces this machine knows, the pinned ones first,
// opened in Eidos MD.
import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useState, type ReactNode } from "react";
import {
  FileActions,
  OpenInEditor,
  openProject,
  openWorkspace,
  PinActions,
  projectImage,
  ProjectQuicklink,
  relativeTime,
  usePins,
  useProjects,
  useWorkspaces,
  workspaceImage,
  WorkspaceQuicklink,
} from "./shared";
import { openSections, type Row, type Shown } from "./lib/pins";
import { shownFolder } from "./lib/projects";
import SearchProject from "./search-project";
import ProjectFolders from "./project-folders";

const SHOWN: Record<Shown, string> = { all: "All", projects: "Projects", workspaces: "Workspaces" };

export default function OpenProject() {
  const projects = useProjects();
  const workspaces = useWorkspaces();
  const { pins, setPins, isLoading: pinsLoading } = usePins();
  const [shown, setShown] = useState<Shown>("all");
  const isLoading = projects.isLoading || workspaces.isLoading || pinsLoading;
  // no row is drawn before the pins are read, so none jumps into Pinned and no pin is saved over the ones kept
  const sections = pinsLoading
    ? openSections([], [], [], shown)
    : openSections(projects.data ?? [], workspaces.data ?? [], pins, shown);
  const pinnedShown = sections.pinned.map((row) => row.path);
  const total =
    sections.pinned.length + sections.starred.length + sections.workspaces.length + sections.projects.length;

  function reload() {
    projects.revalidate();
    workspaces.revalidate();
  }

  const rowActions = (row: Row) => (
    <>
      <ActionPanel.Section>
        <PinActions target={row.path} pins={pins} shown={pinnedShown} setPins={setPins} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.Push
          title="Manage Project Folders"
          icon={Icon.Folder}
          target={<ProjectFolders navigationTitle="Project Folders" />}
          onPop={reload}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "m" },
            Windows: { modifiers: ["ctrl", "shift"], key: "m" },
          }}
        />
        <Action
          title="Reload Projects"
          icon={Icon.ArrowClockwise}
          onAction={reload}
          shortcut={Keyboard.Shortcut.Common.Refresh}
        />
      </ActionPanel.Section>
    </>
  );
  const item = (row: Row) =>
    row.kind === "project" ? (
      <ProjectItem key={row.path} row={row} shared={rowActions(row)} />
    ) : (
      <WorkspaceItem key={row.path} row={row} shared={rowActions(row)} />
    );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Find a project or workspace"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Show"
          storeValue
          onChange={(value) => setShown(value === "projects" || value === "workspaces" ? value : "all")}
        >
          {(Object.keys(SHOWN) as Shown[]).map((value) => (
            <List.Dropdown.Item key={value} title={SHOWN[value]} value={value} />
          ))}
        </List.Dropdown>
      }
    >
      {!isLoading ? <Empty shown={shown} anything={total > 0} onPop={reload} /> : null}
      {sections.pinned.length > 0 ? <List.Section title="Pinned">{sections.pinned.map(item)}</List.Section> : null}
      {sections.starred.length > 0 ? <List.Section title="Starred">{sections.starred.map(item)}</List.Section> : null}
      {sections.workspaces.length > 0 ? (
        <List.Section title="Workspaces">{sections.workspaces.map(item)}</List.Section>
      ) : null}
      {sections.projects.length > 0 ? (
        <List.Section title="Projects">{sections.projects.map(item)}</List.Section>
      ) : null}
    </List>
  );
}

// Shown when nothing is listed for the type chosen, or when what is typed matches nothing.
function Empty(props: { shown: Shown; anything: boolean; onPop: () => void }) {
  if (props.anything) return <List.EmptyView icon={Icon.MagnifyingGlass} title="Nothing matches" />;
  if (props.shown === "workspaces")
    return (
      <List.EmptyView
        icon={Icon.AppWindowGrid2x2}
        title="No Eidos workspaces found"
        description="Make or open a workspace in Eidos MD once, and it is listed here."
      />
    );
  return (
    <List.EmptyView
      icon={Icon.Folder}
      title="No Eidos projects found"
      description="Open a project in Eidos MD once, or add the folders that hold your projects."
      actions={
        <ActionPanel>
          <Action.Push
            title="Add Project Folders"
            icon={Icon.Folder}
            target={<ProjectFolders navigationTitle="Project Folders" />}
            onPop={props.onPop}
          />
        </ActionPanel>
      }
    />
  );
}

function openedAccessory(opened: string | null): List.Item.Accessory[] {
  return opened ? [{ text: relativeTime(opened), tooltip: `Opened ${new Date(opened).toLocaleString()}` }] : [];
}

function pathWords(where: string): string[] {
  return where.split(/[\\/]/).filter((part) => part !== "");
}

function ProjectItem(props: { row: Extract<Row, { kind: "project" }>; shared: ReactNode }) {
  const { project } = props.row;
  return (
    <List.Item
      icon={projectImage(project)}
      title={project.name}
      subtitle={shownFolder(project.root)}
      keywords={pathWords(project.root)}
      accessories={openedAccessory(project.opened)}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action title="Open in Eidos MD" icon={Icon.AppWindow} onAction={() => openProject(project.root)} />
            <Action.Push
              title="Search in Project"
              icon={Icon.MagnifyingGlass}
              target={<SearchProject initialRoot={project.root} />}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <OpenInEditor path={project.root} />
            <FileActions path={project.root} />
            <ProjectQuicklink project={project} />
          </ActionPanel.Section>
          {props.shared}
        </ActionPanel>
      }
    />
  );
}

// A workspace is found by the names of its projects too, so typing a project's name finds the workspaces holding it.
function WorkspaceItem(props: { row: Extract<Row, { kind: "workspace" }>; shared: ReactNode }) {
  const { workspace } = props.row;
  const count = workspace.projects.length;
  return (
    <List.Item
      icon={workspaceImage(workspace)}
      title={workspace.name}
      subtitle={shownFolder(workspace.file)}
      keywords={[
        ...pathWords(workspace.file),
        ...workspace.projects,
        ...workspace.projects.flatMap((name) => name.split(/\s+/)),
      ]}
      accessories={[
        {
          text: count === 1 ? "1 project" : `${count} projects`,
          tooltip: workspace.projects.join(", ") || undefined,
        },
        ...openedAccessory(workspace.opened),
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action title="Open in Eidos MD" icon={Icon.AppWindow} onAction={() => openWorkspace(workspace.file)} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <OpenInEditor path={workspace.file} />
            <FileActions path={workspace.file} />
            <WorkspaceQuicklink workspace={workspace} />
          </ActionPanel.Section>
          {props.shared}
        </ActionPanel>
      }
    />
  );
}
