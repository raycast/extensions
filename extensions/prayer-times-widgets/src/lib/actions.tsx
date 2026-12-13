import { Action, Icon, LaunchType, launchCommand, openExtensionPreferences, showToast, Toast } from "@raycast/api";

export function OpenTodayCommandAction() {
  return (
    <Action
      title="Open Today's Prayer Times"
      icon={Icon.Clock}
      onAction={async () => {
        try {
          await launchCommand({ name: "prayer-times", type: LaunchType.UserInitiated });
        } catch (error) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Failed to Open Today's Prayer Times",
            message: error instanceof Error ? error.message : String(error),
          });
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
          await showToast({
            style: Toast.Style.Failure,
            title: "Failed to Open Qibla Direction",
            message: error instanceof Error ? error.message : String(error),
          });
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
