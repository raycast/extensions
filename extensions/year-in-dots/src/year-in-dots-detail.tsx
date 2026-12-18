import { Action, ActionPanel, Detail, Icon, environment, openExtensionPreferences } from "@raycast/api";
import { useLocalDate } from "./hooks/use-local-date";
import { formatYearSummary, getCalendarMetrics } from "./lib/date-progress";
import { buildCalendarDetail } from "./lib/dot-matrix-svg";
import { getWeekStandard } from "./lib/preferences";

export default function YearInDotsDetailCommand() {
  const { now } = useLocalDate();
  const weekStandard = getWeekStandard();
  const metrics = getCalendarMetrics(now, weekStandard);

  const { uri, description } = buildCalendarDetail(metrics, environment.appearance);

  return (
    <Detail
      markdown={`![${description}](${uri})`}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Year Summary" content={formatYearSummary(metrics)} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
