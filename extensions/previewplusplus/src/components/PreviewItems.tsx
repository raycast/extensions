import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { useState } from "react";
import {
  PreviewGroup,
  PreviewState,
  PreviewWorkspace,
  PreviewWorkspaceTab,
  filterGroups,
  mapWorkspaceColor,
  naturalCompare,
  openGroupInPreview,
  openPreviewApp,
  openWorkspaceInPreview,
  scoreSearchMatch,
  shortenHomePath,
  useWorkspaceTabs,
} from "../lib/previewPlusPlus";

const showFolderInFinderShortcut: Keyboard.Shortcut = {
  modifiers: ["cmd", "shift"],
  key: "f",
};

export function WorkspaceGroupsDetailView({
  workspace,
  groups,
  state,
}: {
  workspace: PreviewWorkspace;
  groups: PreviewGroup[];
  state: PreviewState;
}) {
  const [searchText, setSearchText] = useState("");
  const {
    data: tabs = [],
    isLoading,
    error: tabsError,
    revalidate,
    permissionView,
  } = useWorkspaceTabs(workspace.id);

  if (permissionView) {
    return permissionView;
  }

  const wsGroups = filterGroups(
    groups.filter((g) => g.workspace_id === workspace.id),
    searchText,
  );
  const filteredTabs = searchText.trim()
    ? tabs
        .map((tab) => ({
          tab,
          score: scoreSearchMatch(
            searchText,
            tab.title,
            shortenHomePath(tab.file_path),
          ),
        }))
        .filter(
          (entry): entry is { tab: PreviewWorkspaceTab; score: number } =>
            entry.score !== null,
        )
        .sort(
          (a, b) =>
            b.score - a.score || naturalCompare(a.tab.title, b.tab.title),
        )
        .map((entry) => entry.tab)
    : tabs;
  const wsColor = mapWorkspaceColor(workspace.color);
  const showWorkspaceRow =
    !searchText.trim() ||
    scoreSearchMatch(
      searchText,
      `Open ${workspace.name}`,
      shortenHomePath(workspace.root_path),
    ) !== null;

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      navigationTitle={workspace.name}
      searchBarPlaceholder={`Filter ${workspace.name}...`}
    >
      {showWorkspaceRow ? (
        <List.Section title="Workspace">
          <List.Item
            key={`open-${workspace.id}`}
            title={`Open “${workspace.name}”`}
            subtitle={shortenHomePath(workspace.root_path)}
            icon={{ source: Icon.Folder, tintColor: wsColor }}
            accessories={[
              {
                text: `${workspace.tab_count} ${workspace.tab_count === 1 ? "tab" : "tabs"}`,
              },
              ...(state.lastActiveWorkspaceID === workspace.id &&
              !state.lastActiveGroupID
                ? [
                    {
                      icon: {
                        source: Icon.CheckCircle,
                        tintColor: Color.Green,
                      },
                      tooltip: "Active",
                    },
                  ]
                : []),
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Open Workspace"
                  icon={Icon.ArrowRight}
                  onAction={() => openWorkspaceInPreview(workspace)}
                />
                <Action
                  title="Open in New Window"
                  icon={Icon.AppWindow}
                  onAction={() => openWorkspaceInPreview(workspace, true)}
                />
                {workspace.root_path ? (
                  <Action.ShowInFinder
                    path={workspace.root_path}
                    shortcut={showFolderInFinderShortcut}
                  />
                ) : null}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {wsGroups.length > 0 ? (
        <List.Section
          title={`Groups in ${workspace.name}`}
          subtitle={`${wsGroups.length}`}
        >
          {wsGroups.map((group) => (
            <GroupListItem
              key={group.id}
              group={group}
              state={state}
              workspaces={state.workspaces}
              showParentPrefix={false}
            />
          ))}
        </List.Section>
      ) : null}

      {tabsError ? (
        <List.Section title="Saved Open Tabs">
          <List.Item
            title="Failed to Load Saved Tabs"
            subtitle={tabsError.message}
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
            actions={
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : filteredTabs.length > 0 ? (
        <List.Section
          title="Saved Open Tabs"
          subtitle={`${filteredTabs.length}`}
        >
          {filteredTabs.map((tab) => (
            <List.Item
              key={tab.file_path}
              title={tab.title}
              subtitle={shortenHomePath(tab.file_path)}
              icon={{ source: Icon.Document, tintColor: wsColor }}
              actions={
                <ActionPanel>
                  <Action
                    title="Open Workspace"
                    icon={Icon.ArrowRight}
                    onAction={() => openWorkspaceInPreview(workspace)}
                  />
                  <Action
                    title="Open in New Window"
                    icon={Icon.AppWindow}
                    onAction={() => openWorkspaceInPreview(workspace, true)}
                  />
                  <Action.ShowInFinder path={tab.file_path} />
                  <Action.CopyToClipboard
                    title="Copy File Path"
                    content={tab.file_path}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

export function WorkspaceListItem({
  workspace,
  groups,
  state,
  onReload,
}: {
  workspace: PreviewWorkspace;
  groups: PreviewGroup[];
  state: PreviewState;
  onReload: () => void;
}) {
  const wsGroups = groups.filter((g) => g.workspace_id === workspace.id);
  const wsColor = mapWorkspaceColor(workspace.color);
  const isActive =
    state.lastActiveWorkspaceID === workspace.id && !state.lastActiveGroupID;
  const accessories: List.Item.Accessory[] = [];

  if (wsGroups.length > 0) {
    accessories.push({
      tag: {
        value: `${wsGroups.length} ${wsGroups.length === 1 ? "group" : "groups"}`,
        color: wsColor,
      },
    });
  }
  accessories.push({
    text: `${workspace.tab_count} ${workspace.tab_count === 1 ? "tab" : "tabs"}`,
  });
  if (isActive) {
    accessories.push({
      icon: { source: Icon.CheckCircle, tintColor: Color.Green },
      tooltip: "Last Active",
    });
  }

  return (
    <List.Item
      id={`ws-${workspace.id}`}
      title={workspace.name}
      subtitle={shortenHomePath(workspace.root_path)}
      icon={{ source: Icon.Folder, tintColor: wsColor }}
      keywords={[
        workspace.name,
        workspace.color,
        "workspace",
        ...(workspace.root_path ? workspace.root_path.split("/") : []),
      ]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action
              title="Open Workspace"
              icon={Icon.ArrowRight}
              onAction={() => openWorkspaceInPreview(workspace)}
            />
            <Action
              title="Open in New Window"
              icon={Icon.AppWindow}
              onAction={() => openWorkspaceInPreview(workspace, true)}
            />
            <Action.Push
              title={
                wsGroups.length > 0
                  ? "Browse Groups & Tabs"
                  : "Inspect Workspace Tabs"
              }
              icon={Icon.Layers}
              target={
                <WorkspaceGroupsDetailView
                  workspace={workspace}
                  groups={groups}
                  state={state}
                />
              }
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            {workspace.root_path ? (
              <Action.ShowInFinder
                path={workspace.root_path}
                shortcut={showFolderInFinderShortcut}
              />
            ) : null}
            {workspace.root_path ? (
              <Action.CopyToClipboard
                title="Copy Folder Path"
                content={workspace.root_path}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            ) : null}
            <Action.CopyToClipboard
              title="Copy Workspace ID"
              content={workspace.id}
            />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onReload}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export function GroupListItem({
  group,
  state,
  workspaces,
  showParentPrefix = true,
  onReload,
}: {
  group: PreviewGroup;
  state: PreviewState;
  workspaces: PreviewWorkspace[];
  showParentPrefix?: boolean;
  onReload?: () => void;
}) {
  const groupColor = mapWorkspaceColor(group.color);
  const isActive = state.lastActiveGroupID === group.id;
  const parentWorkspace = group.workspace_id
    ? workspaces.find((w) => w.id === group.workspace_id)
    : undefined;
  const displayTitle =
    showParentPrefix && group.workspace_name
      ? `${group.workspace_name} >> ${group.name}`
      : group.name;
  const subtitle = group.workspace_name
    ? shortenHomePath(group.workspace_root_path)
    : "Independent Group";

  const accessories: List.Item.Accessory[] = [];
  accessories.push({
    tag: {
      value: group.workspace_name ? group.workspace_name : "Independent",
      color: group.workspace_name ? groupColor : Color.Orange,
    },
  });
  accessories.push({
    text: `${group.file_count} ${group.file_count === 1 ? "file" : "files"}`,
  });
  if (isActive) {
    accessories.push({
      icon: { source: Icon.CheckCircle, tintColor: Color.Green },
      tooltip: "Last Active",
    });
  }

  return (
    <List.Item
      id={`grp-${group.id}`}
      title={displayTitle}
      subtitle={subtitle}
      icon={{ source: Icon.Layers, tintColor: groupColor }}
      keywords={[
        group.name,
        group.workspace_name ?? "independent",
        group.color,
        "group",
      ]}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action
              title="Open Group"
              icon={Icon.ArrowRight}
              onAction={() => openGroupInPreview(group)}
            />
            <Action
              title="Open in New Window"
              icon={Icon.AppWindow}
              onAction={() => openGroupInPreview(group, true)}
            />
            {parentWorkspace ? (
              <Action
                title={`Open Parent Workspace (${parentWorkspace.name})`}
                icon={Icon.Folder}
                shortcut={Keyboard.Shortcut.Common.Open}
                onAction={() => openWorkspaceInPreview(parentWorkspace)}
              />
            ) : null}
          </ActionPanel.Section>
          <ActionPanel.Section>
            {group.workspace_root_path ? (
              <Action.ShowInFinder
                path={group.workspace_root_path}
                shortcut={showFolderInFinderShortcut}
              />
            ) : null}
            <Action.CopyToClipboard title="Copy Group ID" content={group.id} />
            {onReload ? (
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={onReload}
              />
            ) : null}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export function PreviewErrorState({
  error,
  onRetry,
}: {
  error: Error;
  onRetry: () => void;
}) {
  return (
    <List.EmptyView
      icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
      title="Failed to Load Preview++ Data"
      description={error.message}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
          <Action
            title="Open Preview++"
            icon={Icon.AppWindow}
            onAction={openPreviewApp}
          />
        </ActionPanel>
      }
    />
  );
}

export function PreviewEmptyState({ dbExists }: { dbExists: boolean }) {
  return (
    <List.EmptyView
      icon={Icon.Desktop}
      title={
        dbExists
          ? "No Matching Workspaces or Groups"
          : "Preview++ Database Not Found"
      }
      description={
        dbExists
          ? "Create a workspace or group inside Preview++, or broaden your search filter."
          : "Launch Preview++ once to initialize workspaces and groups."
      }
      actions={
        <ActionPanel>
          <Action
            title="Open Preview++"
            icon={Icon.AppWindow}
            onAction={openPreviewApp}
          />
        </ActionPanel>
      }
    />
  );
}
