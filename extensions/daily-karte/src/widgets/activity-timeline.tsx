import { Widget } from "@raycast/api";
import { dateKey, formatDuration } from "daily-karte";
import { getWidgetSession } from "../auth";
import { ACTIVITY_COLORS, activityIcon, useLoad } from "../components";
import { dayTimelineItems, formatEntryTimeRange, recordsToEntries } from "../lib/charts";
import { readWidgetRecords } from "../lib/activity-query";
import { periodBounds } from "../lib/activity-views";
import { todayPresentation } from "../lib/presentation";
import { WidgetAuthActions, WidgetNavigationActions } from "./shared";

async function loadTimelineData() {
  const session = await getWidgetSession();
  if (!session) return null;
  const now = Date.now();
  const day = dateKey(now);
  const { from, through } = periodBounds(now, "day");
  const entries = recordsToEntries(await readWidgetRecords(session, from, through));
  const presentation = todayPresentation(entries, day);
  return {
    summary: presentation.summary,
    items: dayTimelineItems(presentation.entries, 12),
  };
}

export default function ActivityTimeline() {
  const { value, loading, error, refresh } = useLoad(loadTimelineData);

  if (error || value === null) {
    return (
      <Widget.List
        layout={Widget.List.Layout.Tiles}
        isLoading={loading}
        actions={<WidgetAuthActions error={error} refresh={refresh} />}
      >
        {error ? (
          <Widget.EmptyState title="Couldn’t Load Timeline" subtitle="Check your connection and try again" />
        ) : (
          <Widget.EmptyState title="Signed Out" subtitle="Sign in to Daily Karte with Google" />
        )}
      </Widget.List>
    );
  }

  const empty = !value || value.items.length === 0;

  return (
    <Widget.List
      layout={Widget.List.Layout.Tiles}
      isLoading={loading}
      actions={value && <WidgetNavigationActions primary={empty ? "record-activity" : "today"} refresh={refresh} />}
    >
      <Widget.EmptyState title="No Activities Today" subtitle="Record an activity to build today’s timeline" />
      {value?.items.map((entry) => {
        const timeRange = formatEntryTimeRange(entry);
        const durationText = entry.duration === null ? "Untimed" : formatDuration(entry.duration);
        return (
          <Widget.List.Item
            key={entry.id}
            id={entry.id}
            icon={{
              value: activityIcon(entry),
              tooltip: `${entry.name} · ${timeRange} · ${durationText}`,
            }}
            title={entry.name}
            subtitle={timeRange}
            accessories={[
              entry.duration === null
                ? { text: "Untimed", tooltip: "Recorded without duration" }
                : {
                    text: { value: durationText, color: ACTIVITY_COLORS[entry.color] },
                    tooltip: "Estimated duration",
                  },
            ]}
            actions={<WidgetNavigationActions primary="today" refresh={refresh} />}
          />
        );
      })}
    </Widget.List>
  );
}
