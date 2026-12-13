import { Action, Icon, LaunchType, launchCommand, openExtensionPreferences } from "@raycast/api";
import { getStrings } from "./i18n";
import type { Language } from "./types";

export function OpenTodayCommandAction({ language }: { language: Language }) {
  const strings = getStrings(language);
  return (
    <Action
      title={strings.openTodayTimes}
      icon={Icon.Clock}
      onAction={async () => {
        await launchCommand({ name: "prayer-times", type: LaunchType.UserInitiated });
      }}
    />
  );
}

export function OpenQiblaCommandAction({ language }: { language: Language }) {
  const strings = getStrings(language);
  return (
    <Action
      title={strings.openQibla}
      icon={Icon.Compass}
      onAction={async () => {
        await launchCommand({ name: "qibla", type: LaunchType.UserInitiated });
      }}
    />
  );
}

export function OpenPreferencesAction({ language }: { language: Language }) {
  const strings = getStrings(language);
  return (
    <Action
      title={strings.openPreferences}
      icon={Icon.Gear}
      onAction={async () => {
        await openExtensionPreferences();
      }}
    />
  );
}

export function RetryAction({ language, onRetry }: { language: Language; onRetry: () => void }) {
  const strings = getStrings(language);
  return <Action title={strings.retry} icon={Icon.ArrowClockwise} onAction={onRetry} />;
}
