import {
  Action,
  ActionPanel,
  Color,
  Icon,
  showToast,
  Toast,
} from "@raycast/api";
import type { Workspace } from "../api/types";
import { safeText } from "../lib/e2ee";
import { commandShortcut, getWorkspaceIcon } from "../lib/ui";
import { ALL_WORKSPACES_ID } from "../lib/workspaces";

interface WorkspaceSwitcherActionProps {
  workspaces: Workspace[];
  selectedId: string;
  allowAll?: boolean;
  onSelect: (workspaceId: string) => Promise<void>;
}

export function WorkspaceSwitcherAction({
  workspaces,
  selectedId,
  allowAll = false,
  onSelect,
}: WorkspaceSwitcherActionProps) {
  if (workspaces.length <= 1 && !allowAll) return null;

  return (
    <ActionPanel.Submenu
      title="Switch Workspace"
      icon={Icon.Switch}
      shortcut={commandShortcut("w", "shift")}
    >
      {allowAll && workspaces.length > 1 && (
        <Action
          title="All Workspaces"
          icon={
            selectedId === ALL_WORKSPACES_ID
              ? { source: Icon.CheckCircle, tintColor: Color.Green }
              : { source: Icon.Globe, tintColor: Color.Purple }
          }
          onAction={async () => {
            await onSelect(ALL_WORKSPACES_ID);
            await showToast({
              style: Toast.Style.Success,
              title: "Switched to All Workspaces",
            });
          }}
        />
      )}
      {workspaces.map((ws) => {
        const isActive = ws.id === selectedId;
        const name = safeText(ws.name);
        return (
          <Action
            key={ws.id}
            title={ws.default ? `${name} (Default)` : name}
            icon={
              isActive
                ? { source: Icon.CheckCircle, tintColor: Color.Green }
                : getWorkspaceIcon(ws)
            }
            onAction={async () => {
              await onSelect(ws.id);
              await showToast({
                style: Toast.Style.Success,
                title: `Workspace: ${name}`,
              });
            }}
          />
        );
      })}
    </ActionPanel.Submenu>
  );
}
