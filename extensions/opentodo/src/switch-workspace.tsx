import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useState } from "react";
import { formatErrorMessage } from "./api/errors";
import { getExtensionPreferences, getOpenTodoClient } from "./api/instance";
import {
  ALL_WORKSPACE_FEATURES,
  type Workspace,
  type WorkspaceFeatureKey,
} from "./api/types";
import { useOpenTodoData } from "./hooks/useOpenTodoData";
import { useActiveWorkspace } from "./hooks/useWorkspace";
import { getBuiltInViewWebUrl, getWorkspaceActivityWebUrl } from "./lib/urls";
import { getWorkspaceIcon } from "./lib/ui";
import {
  ALL_WORKSPACES_ID,
  WORKSPACE_FEATURE_LABELS,
  computeWorkspaceStats,
  isWorkspaceFeatureEnabled,
} from "./lib/workspaces";

function CreateWorkspaceForm({
  onCreated,
}: {
  onCreated: (ws: Workspace) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#2563eb");

  async function handleSubmit() {
    if (!name.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Workspace name is required",
      });
      return;
    }
    try {
      const created = await getOpenTodoClient().createWorkspace({
        name: name.trim(),
        color: color || null,
      });
      await showToast({
        style: Toast.Style.Success,
        title: `Created workspace "${created.name}"`,
      });
      await onCreated(created);
      pop();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to create workspace",
        message: formatErrorMessage(err),
      });
    }
  }

  return (
    <Form
      navigationTitle="Create Workspace"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Workspace"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="e.g. Work, Family, Side Project"
        value={name}
        onChange={setName}
      />
      <Form.Dropdown id="color" title="Color" value={color} onChange={setColor}>
        <Form.Dropdown.Item
          value="#2563eb"
          title="Blue"
          icon={{ source: Icon.CircleFilled, tintColor: "#2563eb" }}
        />
        <Form.Dropdown.Item
          value="#059669"
          title="Emerald"
          icon={{ source: Icon.CircleFilled, tintColor: "#059669" }}
        />
        <Form.Dropdown.Item
          value="#7c3aed"
          title="Purple"
          icon={{ source: Icon.CircleFilled, tintColor: "#7c3aed" }}
        />
        <Form.Dropdown.Item
          value="#ea580c"
          title="Orange"
          icon={{ source: Icon.CircleFilled, tintColor: "#ea580c" }}
        />
        <Form.Dropdown.Item
          value="#dc2626"
          title="Red"
          icon={{ source: Icon.CircleFilled, tintColor: "#dc2626" }}
        />
        <Form.Dropdown.Item
          value="#475569"
          title="Slate"
          icon={{ source: Icon.CircleFilled, tintColor: "#475569" }}
        />
      </Form.Dropdown>
    </Form>
  );
}

function WorkspaceFeaturesManager({
  workspace,
  onChanged,
}: {
  workspace: Workspace;
  onChanged: () => Promise<void>;
}) {
  const [localFeatures, setLocalFeatures] = useState(workspace.features ?? {});
  const canEdit =
    workspace.role === "owner" ||
    workspace.role === "admin" ||
    workspace.default;

  async function toggleFeature(key: WorkspaceFeatureKey) {
    const currentlyEnabled = localFeatures[key] !== false;
    const nextValue = !currentlyEnabled;
    setLocalFeatures((prev) => ({ ...prev, [key]: nextValue }));
    try {
      await getOpenTodoClient().updateWorkspace(workspace.id, {
        features: { [key]: nextValue },
      });
      await showToast({
        style: Toast.Style.Success,
        title: `${WORKSPACE_FEATURE_LABELS[key].title}: ${nextValue ? "Enabled" : "Disabled"}`,
        message: workspace.name,
      });
      await onChanged();
    } catch (err) {
      setLocalFeatures((prev) => ({ ...prev, [key]: currentlyEnabled }));
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to toggle feature",
        message: formatErrorMessage(err),
      });
    }
  }

  return (
    <List
      navigationTitle={`Features · ${workspace.name}`}
      searchBarPlaceholder="Filter workspace features…"
    >
      {ALL_WORKSPACE_FEATURES.map((key) => {
        const enabled = localFeatures[key] !== false;
        const meta = WORKSPACE_FEATURE_LABELS[key];
        return (
          <List.Item
            key={key}
            title={meta.title}
            subtitle={meta.description}
            icon={
              enabled
                ? { source: Icon.CheckCircle, tintColor: Color.Green }
                : { source: Icon.Circle, tintColor: Color.SecondaryText }
            }
            accessories={[
              {
                tag: {
                  value: enabled ? "ON" : "OFF",
                  color: enabled ? Color.Green : Color.SecondaryText,
                },
              },
            ]}
            actions={
              <ActionPanel>
                {canEdit && (
                  <Action
                    title={
                      enabled ? `Disable ${meta.title}` : `Enable ${meta.title}`
                    }
                    icon={enabled ? Icon.EyeDisabled : Icon.CheckCircle}
                    onAction={() => toggleFeature(key)}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export default function SwitchWorkspaceCommand() {
  const prefs = getExtensionPreferences();
  const { data, isLoading, error, revalidate, partitioner } = useOpenTodoData();
  const workspaces = data?.workspaces ?? [];
  const wsState = useActiveWorkspace(workspaces, { allowAll: true });

  const isScopedToken = getOpenTodoClient().isWorkspaceScopedToken;

  return (
    <List
      isLoading={isLoading}
      navigationTitle="OpenTodo Workspaces"
      searchBarPlaceholder="Search workspaces to switch context…"
      isShowingDetail={workspaces.length > 0}
    >
      {error && workspaces.length === 0 ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not connect to OpenTodo"
          description={formatErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => revalidate()}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {workspaces.length > 1 && (
            <List.Section title="Combined View (Today, Upcoming & Search)">
              <List.Item
                title="All Workspaces"
                subtitle="Combine Today, Upcoming & Search across workspaces"
                icon={
                  wsState.isAllWorkspaces
                    ? { source: Icon.CheckCircle, tintColor: Color.Green }
                    : { source: Icon.Globe, tintColor: Color.Purple }
                }
                accessories={
                  wsState.isAllWorkspaces
                    ? [{ tag: { value: "Active", color: Color.Green } }]
                    : undefined
                }
                detail={
                  <List.Item.Detail
                    markdown={`# All Workspaces\n\nAggregates **Today**, **Upcoming**, and **Search** across all ${workspaces.length} accessible workspaces.\n\n> Strictly workspace-scoped commands (**Projects**, **Notes**, **Habits**, **Routines**, **Inbox**, **Quick Add**) remain isolated to your default workspace (**${wsState.defaultWorkspace?.name ?? "Personal"}**) when All Workspaces is active, matching OpenTodo's own boundary rules.`}
                  />
                }
                actions={
                  <ActionPanel>
                    <Action
                      title="Activate All Workspaces Mode"
                      icon={Icon.Globe}
                      onAction={async () => {
                        await wsState.setActiveWorkspace(ALL_WORKSPACES_ID);
                        await showToast({
                          style: Toast.Style.Success,
                          title: "Switched to All Workspaces",
                        });
                      }}
                    />
                  </ActionPanel>
                }
              />
            </List.Section>
          )}

          <List.Section
            title={`Workspaces (${workspaces.length})${isScopedToken ? " · Scoped Token" : ""}`}
          >
            {workspaces.map((ws) => {
              const isActive =
                !wsState.isAllWorkspaces && wsState.selectedId === ws.id;
              const stats =
                partitioner && data
                  ? computeWorkspaceStats(ws, partitioner, {
                      tasks: data.tasks,
                      projects: data.projects,
                      notes: data.notes,
                      labels: data.labels,
                    })
                  : null;

              const enabledList = ALL_WORKSPACE_FEATURES.filter((f) =>
                isWorkspaceFeatureEnabled(ws, f),
              ).map((f) => WORKSPACE_FEATURE_LABELS[f].title);
              const disabledList = ALL_WORKSPACE_FEATURES.filter(
                (f) => !isWorkspaceFeatureEnabled(ws, f),
              ).map((f) => WORKSPACE_FEATURE_LABELS[f].title);

              return (
                <List.Item
                  key={ws.id}
                  title={ws.name}
                  subtitle={
                    ws.default ? "Default" : ws.role ? ws.role : undefined
                  }
                  icon={
                    isActive
                      ? { source: Icon.CheckCircle, tintColor: Color.Green }
                      : getWorkspaceIcon(ws)
                  }
                  accessories={[
                    ...(isActive
                      ? [{ tag: { value: "Active", color: Color.Green } }]
                      : []),
                    ...(stats
                      ? [
                          {
                            text: `${stats.openTasks} ${stats.openTasks === 1 ? "task" : "tasks"}`,
                          },
                        ]
                      : []),
                  ]}
                  detail={
                    <List.Item.Detail
                      metadata={
                        <List.Item.Detail.Metadata>
                          <List.Item.Detail.Metadata.Label
                            title="Workspace"
                            text={ws.name}
                          />
                          <List.Item.Detail.Metadata.Label
                            title="Role"
                            text={
                              ws.default
                                ? "Owner (Default)"
                                : (ws.role ?? "member")
                            }
                          />
                          {stats && (
                            <>
                              <List.Item.Detail.Metadata.Separator />
                              <List.Item.Detail.Metadata.Label
                                title="Open Tasks"
                                text={String(stats.openTasks)}
                              />
                              <List.Item.Detail.Metadata.Label
                                title="Active Projects"
                                text={String(stats.projects)}
                              />
                              <List.Item.Detail.Metadata.Label
                                title="Standalone Notes"
                                text={String(stats.notes)}
                              />
                              <List.Item.Detail.Metadata.Label
                                title="Active Habits"
                                text={String(stats.habits)}
                              />
                              <List.Item.Detail.Metadata.Label
                                title="Labels"
                                text={String(stats.labels)}
                              />
                            </>
                          )}
                          <List.Item.Detail.Metadata.Separator />
                          <List.Item.Detail.Metadata.TagList title="Enabled Features">
                            {enabledList.map((label) => (
                              <List.Item.Detail.Metadata.TagList.Item
                                key={label}
                                text={label}
                                color={Color.Green}
                              />
                            ))}
                          </List.Item.Detail.Metadata.TagList>
                          {disabledList.length > 0 && (
                            <List.Item.Detail.Metadata.TagList title="Disabled Features">
                              {disabledList.map((label) => (
                                <List.Item.Detail.Metadata.TagList.Item
                                  key={label}
                                  text={label}
                                  color={Color.SecondaryText}
                                />
                              ))}
                            </List.Item.Detail.Metadata.TagList>
                          )}
                          {data?.me?.encryption?.enabled && (
                            <>
                              <List.Item.Detail.Metadata.Separator />
                              <List.Item.Detail.Metadata.Label
                                title="Encryption"
                                text="Account E2EE enabled (personal fields encrypted)"
                                icon={{
                                  source: Icon.Lock,
                                  tintColor: Color.Yellow,
                                }}
                              />
                            </>
                          )}
                        </List.Item.Detail.Metadata>
                      }
                    />
                  }
                  actions={
                    <ActionPanel>
                      <Action
                        title={`Switch to ${ws.name}`}
                        icon={Icon.CheckCircle}
                        onAction={async () => {
                          await wsState.setActiveWorkspace(ws.id);
                          await showToast({
                            style: Toast.Style.Success,
                            title: `Active workspace: ${ws.name}`,
                          });
                        }}
                      />
                      <Action.Push
                        title="Manage Workspace Features"
                        icon={Icon.AppWindowGrid2x2}
                        shortcut={{ modifiers: ["cmd"], key: "f" }}
                        target={
                          <WorkspaceFeaturesManager
                            workspace={ws}
                            onChanged={async () => {
                              await revalidate();
                            }}
                          />
                        }
                      />
                      {!isScopedToken && (
                        <Action.Push
                          title="Create New Workspace"
                          icon={Icon.Plus}
                          shortcut={Keyboard.Shortcut.Common.New}
                          target={
                            <CreateWorkspaceForm
                              onCreated={async (created) => {
                                await wsState.setActiveWorkspace(created.id);
                                await revalidate();
                              }}
                            />
                          }
                        />
                      )}
                      <Action.OpenInBrowser
                        title="Open Workspace Activity in OpenTodo"
                        url={getWorkspaceActivityWebUrl(prefs.serverUrl, ws.id)}
                        shortcut={Keyboard.Shortcut.Common.Open}
                      />
                      <Action.OpenInBrowser
                        title="Open Workspace Settings"
                        url={getBuiltInViewWebUrl(
                          prefs.serverUrl,
                          "settings/workspaces",
                        )}
                      />
                      <Action.CopyToClipboard
                        title="Copy Workspace ID"
                        content={ws.id}
                      />
                      <Action
                        title="Refresh"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={() => revalidate()}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        </>
      )}
    </List>
  );
}
