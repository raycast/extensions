import {
  Action,
  ActionPanel,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { formatErrorMessage } from "../api/errors";
import { getExtensionPreferences, getOpenTodoClient } from "../api/instance";
import type { Workspace, WorkspaceFeatureKey } from "../api/types";
import { getBuiltInViewWebUrl } from "../lib/urls";
import { WORKSPACE_FEATURE_LABELS } from "../lib/workspaces";
import { WorkspaceSwitcherAction } from "./WorkspaceSwitcherAction";

interface WorkspaceFeatureDisabledViewProps {
  workspace: Workspace;
  workspaces: Workspace[];
  feature: WorkspaceFeatureKey;
  onSelectWorkspace: (workspaceId: string) => Promise<void>;
  onFeatureEnabled?: () => Promise<void>;
}

export function WorkspaceFeatureDisabledView({
  workspace,
  workspaces,
  feature,
  onSelectWorkspace,
  onFeatureEnabled,
}: WorkspaceFeatureDisabledViewProps) {
  const meta = WORKSPACE_FEATURE_LABELS[feature];
  const canManage =
    workspace.role === "owner" ||
    workspace.role === "admin" ||
    workspace.default;
  const prefs = getExtensionPreferences();

  return (
    <List.EmptyView
      icon={Icon.EyeDisabled}
      title={`${meta.title} is disabled in "${workspace.name}"`}
      description={`${meta.description}. Switch to another workspace (⌘⇧W) or re-enable ${meta.title} for this workspace.`}
      actions={
        <ActionPanel>
          <WorkspaceSwitcherAction
            workspaces={workspaces}
            selectedId={workspace.id}
            onSelect={onSelectWorkspace}
          />
          {canManage && (
            <Action
              title={`Enable ${meta.title} in ${workspace.name}`}
              icon={Icon.CheckCircle}
              onAction={async () => {
                try {
                  await getOpenTodoClient().updateWorkspace(workspace.id, {
                    features: { [feature]: true },
                  });
                  await showToast({
                    style: Toast.Style.Success,
                    title: `Enabled ${meta.title} in ${workspace.name}`,
                  });
                  await onFeatureEnabled?.();
                } catch (err) {
                  await showToast({
                    style: Toast.Style.Failure,
                    title: "Could not update workspace features",
                    message: formatErrorMessage(err),
                  });
                }
              }}
            />
          )}
          <Action.OpenInBrowser
            title="Open Workspace Settings in OpenTodo"
            url={getBuiltInViewWebUrl(prefs.serverUrl, "settings/workspaces")}
          />
        </ActionPanel>
      }
    />
  );
}
