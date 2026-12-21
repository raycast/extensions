import { Action, Icon, LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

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
          try {
            await launchCommand({ name: "ask-ai", type: LaunchType.UserInitiated });
          } catch (error) {
            await showFailureToast(error, { title: "Failed to open Ask AI" });
          }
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
          try {
            await launchCommand({ name: "manage-models", type: LaunchType.UserInitiated });
          } catch (error) {
            await showFailureToast(error, { title: "Failed to open Manage Models" });
          }
        }}
      />
    );
  }
  return undefined;
}
