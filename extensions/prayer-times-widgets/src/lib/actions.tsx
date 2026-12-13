import { Action, Icon, LaunchType, launchCommand, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export function OpenTodayCommandAction() {
  return (
    <Action
      title="Open Today's Prayer Times"
      icon={Icon.Clock}
      onAction={async () => {
        try {
          await launchCommand({ name: "prayer-times", type: LaunchType.UserInitiated });
        } catch (error) {
          await showFailureToast(error, { title: "Failed to Open Today's Prayer Times" });
        }
      }}
    />
  );
}

export function OpenQiblaCommandAction() {
  return (
    <Action
      title="Open Qibla Direction"
      icon={Icon.Compass}
      onAction={async () => {
        try {
          await launchCommand({ name: "qibla", type: LaunchType.UserInitiated });
        } catch (error) {
          await showFailureToast(error, { title: "Failed to Open Qibla Direction" });
        }
      }}
    />
  );
}

export function OpenPreferencesAction() {
  return (
    <Action
      title="Open Preferences"
      icon={Icon.Gear}
      onAction={async () => {
        await openExtensionPreferences();
      }}
    />
  );
}

export function RetryAction({ onRetry }: { onRetry: () => void }) {
  return <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />;
}
