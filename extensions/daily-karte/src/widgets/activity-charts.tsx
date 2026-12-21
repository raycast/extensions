import { Color, Widget } from "@raycast/api";
import { dateKey, formatDuration, summarizeDay, summarizeWeek } from "daily-karte";
import { getWidgetSession } from "../auth";
import { ACTIVITY_COLORS, activityIcon, useLoad } from "../components";
import { activityWeekSeries, hourlyTodaySeries, recordsToEntries, weeklyTotalsSeries } from "../lib/charts";
import { readWidgetRecords } from "../lib/activity-query";
import { periodBounds } from "../lib/activity-views";
import { WidgetAuthActions, WidgetNavigationActions } from "./shared";

async function loadChartsData() {
  const session = await getWidgetSession();
  if (!session) return null;
  const now = Date.now();
  const today = dateKey(now);
  const { from, through } = periodBounds(now, "week");
  const entries = recordsToEntries(await readWidgetRecords(session, from, through));
  const daySummary = summarizeDay(entries, today);
  const weekSummary = summarizeWeek(entries, today);
  return {
    today,
    daySummary,
    todayHourly: hourlyTodaySeries(entries, today, now),
    weekSeries: weeklyTotalsSeries(weekSummary, today),
    activities: activityWeekSeries(weekSummary, today, 10),
  };
}

function recordCountLabel(count: number): string {
  return `${count} ${count === 1 ? "record" : "records"}`;
}

export default function ActivityCharts() {
  const { value, loading, error, refresh } = useLoad(loadChartsData);

  if (error || value === null) {
    return (
      <Widget.Charts isLoading={loading} actions={<WidgetAuthActions error={error} refresh={refresh} />}>
        {error ? (
          <Widget.EmptyState title="Couldn’t Load Charts" subtitle="Check your connection and try again" />
        ) : (
          <Widget.EmptyState title="Signed Out" subtitle="Sign in to Daily Karte with Google" />
        )}
      </Widget.Charts>
    );
  }

  const empty = !value || value.weekSeries.count === 0;

  return (
    <Widget.Charts
      isLoading={loading}
      actions={value && <WidgetNavigationActions primary={empty ? "record-activity" : "this-week"} refresh={refresh} />}
    >
      <Widget.EmptyState title="No Activities This Week" subtitle="Record an activity to see your charts" />
      {!empty && (
        <>
          <Widget.Charts.Item
            id="today-hourly"
            title="Today"
            color={Color.Blue}
            points={value.todayHourly.points}
            start={value.todayHourly.start}
            end={value.todayHourly.end}
            min={value.todayHourly.min}
            max={value.todayHourly.max}
            accessories={[
              value.todayHourly.timedMinutes > 0
                ? {
                    // The plotted minutes, so an activity that crosses midnight is not counted twice.
                    text: formatDuration(value.todayHourly.timedMinutes),
                    tooltip: `${recordCountLabel(value.daySummary.count)} today`,
                  }
                : value.daySummary.count > 0
                  ? {
                      text: recordCountLabel(value.daySummary.count),
                      tooltip: "Untimed records today",
                    }
                  : {
                      text: "0 min",
                      tooltip: "No activities today yet",
                    },
            ]}
            actions={<WidgetNavigationActions primary="today" refresh={refresh} />}
          />
          <Widget.Charts.Item
            id="week-daily"
            title="This Week"
            color={Color.Green}
            points={value.weekSeries.points}
            min={value.weekSeries.min}
            max={value.weekSeries.max}
            referenceLine={value.weekSeries.referenceLine}
            accessories={[
              {
                text:
                  value.weekSeries.totalMinutes > 0
                    ? formatDuration(value.weekSeries.totalMinutes)
                    : recordCountLabel(value.weekSeries.count),
                tooltip: `${recordCountLabel(value.weekSeries.count)} this week`,
              },
              ...(value.weekSeries.referenceLine !== undefined
                ? [
                    {
                      text: `avg ${formatDuration(value.weekSeries.referenceLine)}`,
                      tooltip: "Daily average this week",
                    },
                  ]
                : []),
            ]}
            actions={<WidgetNavigationActions primary="this-week" refresh={refresh} />}
          />
          {value.activities.map((item) => (
            <Widget.Charts.Item
              key={item.id}
              id={item.id}
              title={item.activity.name}
              color={ACTIVITY_COLORS[item.activity.color] ?? Color.PrimaryText}
              points={item.points}
              min={item.min}
              max={item.max}
              accessories={[
                {
                  icon: activityIcon(item.activity),
                  text:
                    item.mode === "minutes"
                      ? formatDuration(item.activity.minutes)
                      : recordCountLabel(item.activity.count),
                  tooltip:
                    item.todayMinutes > 0
                      ? `${recordCountLabel(item.activity.count)} this week · ${formatDuration(item.todayMinutes)} today`
                      : item.todayCount > 0
                        ? `${recordCountLabel(item.activity.count)} this week · ${item.todayCount} today`
                        : `${recordCountLabel(item.activity.count)} this week`,
                },
              ]}
              actions={
                <WidgetNavigationActions primary={item.todayCount > 0 ? "today" : "this-week"} refresh={refresh} />
              }
            />
          ))}
        </>
      )}
    </Widget.Charts>
  );
}
