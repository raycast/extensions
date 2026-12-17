import { Action, Icon, LaunchType, launchCommand } from "@raycast/api";

export type WidgetClickAction = "test" | "ask" | "manage" | "none";

/**
 * Build the primary action for a widget from its configured click behavior.
 * Returns undefined for "none" so callers can omit the ActionPanel entirely.
 */
export function buildWidgetPrimaryAction(
  clickAction: WidgetClickAction,
  onTest: () => void,
): React.ReactElement | undefined {
  if (clickAction === "test") {
    return <Action title="Test All Connections" icon={Icon.Globe} onAction={onTest} />;
  }
  if (clickAction === "ask") {
    return (
      <Action
        title="Open Ask AI"
        icon={Icon.ArrowRight}
        onAction={async () => {
          await launchCommand({ name: "ask-ai", type: LaunchType.UserInitiated });
        }}
      />
    );
  }
  if (clickAction === "manage") {
    return (
      <Action
        title="Open Manage Models"
        icon={Icon.ArrowRight}
        onAction={async () => {
          await launchCommand({ name: "manage-models", type: LaunchType.UserInitiated });
        }}
      />
    );
  }
  return undefined;
}
