import { Icon, launchCommand, LaunchType, MenuBarExtra, openExtensionPreferences } from "@raycast/api";
import { useTodaySummary } from "./hooks";
import { getDuration } from "./utils";

export default function Command() {
  const { data, error, isLoading } = useTodaySummary();
  const seconds = data?.cumulative_total.seconds;
  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={error ? Icon.Warning : "icon.png"}
      title={seconds === undefined ? undefined : `Today: ${getDuration(seconds)}`}
      tooltip={error?.message ?? "Today's WakaTime activity"}
    >
      {error && <MenuBarExtra.Item title={error.message} />}
      <MenuBarExtra.Item
        title="Open Coding Insights"
        icon={Icon.BarChart}
        onAction={() => launchCommand({ name: "coding-insights", type: LaunchType.UserInitiated })}
      />
      <MenuBarExtra.Item title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </MenuBarExtra>
  );
}
