import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";

import { useClocks } from "../lib/clocks";
import { useClockSettings, useCurrentMinute } from "../lib/hooks";
import { readClock } from "../lib/time";

export default function WorldClocks() {
  const { value: clocks, isLoading: isLoadingClocks } = useClocks();
  const { data: settings, isLoading: isLoadingSettings } = useClockSettings();
  const now = useCurrentMinute();
  const localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <Widget.List
      isLoading={isLoadingClocks || isLoadingSettings}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Manage Clocks"
            icon={Icon.Clock}
            onAction={() => launchCommand({ name: "manage-clocks", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No Clocks yet" subtitle="Press Enter to add one" />
      {settings &&
        clocks?.map((clock) => {
          const reading = readClock(now, clock.timeZone, localTimeZone, settings.hourCycle, settings.locale);
          return (
            <Widget.List.Item
              key={clock.id}
              title={clock.label}
              subtitle={reading.relativeDay}
              accessories={[{ text: reading.time, tooltip: reading.fullDate }]}
            />
          );
        })}
    </Widget.List>
  );
}
