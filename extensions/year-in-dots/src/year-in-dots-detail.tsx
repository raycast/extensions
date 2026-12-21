import { Action, ActionPanel, Cache, Detail, Icon, environment, openExtensionPreferences } from "@raycast/api";
import { useState } from "react";
import { useLocalDate } from "./hooks/use-local-date";
import { formatYearSummary, getCalendarMetrics } from "./lib/date-progress";
import { buildCalendarDetail, type CalendarLayout } from "./lib/dot-matrix-svg";
import { getWeekStandard } from "./lib/preferences";

const cache = new Cache();

export default function YearInDotsDetailCommand() {
  const [layout, setLayout] = useState<CalendarLayout>(() => (cache.get("layout") === "monthly" ? "monthly" : "daily"));
  const nextLayout = layout === "daily" ? "monthly" : "daily";
  const { now } = useLocalDate();
  const weekStandard = getWeekStandard();
  const metrics = getCalendarMetrics(now, weekStandard);

  const { uri, description } = buildCalendarDetail(metrics, environment.appearance, layout);

  return (
    <Detail
      markdown={`![${description}](${uri})`}
      actions={
        <ActionPanel>
          <Action
            title="Switch View"
            icon={nextLayout === "monthly" ? Icon.Calendar : Icon.AppWindowGrid3x3}
            shortcut={{ modifiers: ["cmd"], key: "g" }}
            onAction={() => {
              cache.set("layout", nextLayout);
              setLayout(nextLayout);
            }}
          />
          <Action.CopyToClipboard title="Copy Year Summary" content={formatYearSummary(metrics)} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
