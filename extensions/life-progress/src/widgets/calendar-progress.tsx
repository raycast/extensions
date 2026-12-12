import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
async function readProgress() {
  const now = new Date();
  const yearStart = new Date(now.getFullYear(), 0, 1).getTime();
  const yearEnd = new Date(now.getFullYear() + 1, 0, 1).getTime();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  return [
    { title: "Year", fraction: (now.getTime() - yearStart) / (yearEnd - yearStart) },
    { title: "Month", fraction: (now.getTime() - monthStart) / (monthEnd - monthStart) },
  ];
}
export default function CalendarProgressWidget() {
  const { data, isLoading, revalidate } = useCachedPromise(readProgress, []);
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Life Progress"
            icon={Icon.Calendar}
            onAction={() => launchCommand({ name: "life-progress", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Loading calendar progress" />
      {data?.map((item) => (
        <Widget.Gauges.Item
          key={item.title}
          title={item.title}
          fraction={item.fraction}
          value={`${(item.fraction * 100).toFixed(1)}%`}
          color={Color.Blue}
        />
      ))}
    </Widget.Gauges>
  );
}
