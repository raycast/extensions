import { List, ActionPanel, Detail, Action, Icon } from "@raycast/api";
import { useState } from "react";
import { LeaveActions } from "./leave-actions";
import { useClocky, useNow } from "./use-clocky";
import { dayKey, formatDayLabel, formatDelta, getWeekSummary, msToClock, startOfWeek } from "./utils";

export default function Command() {
  const { data, refresh, error } = useClocky();
  const now = useNow();
  const [referenceDate, setReferenceDate] = useState<Date>();
  if (!data || error)
    return (
      <List searchBarPlaceholder="Filter days of the week" isLoading={!error}>
        <List.EmptyView title={error ?? "Loading…"} />
      </List>
    );
  const weekStart = startOfWeek(referenceDate ?? now);
  const isCurrentWeek = weekStart.getTime() === startOfWeek(now).getTime();
  const week = getWeekSummary(data.sessions, weekStart, data.calendar, now);
  const { days, totals: weeklyTotals, delta: weeklyDelta } = week;

  const goToPreviousWeek = () => {
    const previous = new Date(weekStart);
    previous.setDate(previous.getDate() - 7);
    setReferenceDate(previous);
  };

  const goToNextWeek = () => {
    const next = new Date(weekStart);
    next.setDate(next.getDate() + 7);
    setReferenceDate(next);
  };

  const weekNavigationActions = (
    <ActionPanel.Section>
      <Action title="Previous Week" icon={Icon.ArrowLeft} onAction={goToPreviousWeek} />
      <Action title="Next Week" icon={Icon.ArrowRight} onAction={goToNextWeek} />
    </ActionPanel.Section>
  );

  const sectionTitle = isCurrentWeek
    ? `Week - ${msToClock(weeklyTotals.net)} net`
    : `Week of ${formatDayLabel(weekStart)} - ${msToClock(weeklyTotals.net)} net`;

  return (
    <List searchBarPlaceholder="Filter days of the week">
      <List.Section
        title={sectionTitle}
        subtitle={`Target ${msToClock(week.targetMs)} | Breaks ${msToClock(weeklyTotals.breaks)} | ${isCurrentWeek ? "So far" : "Delta"} ${formatDelta(weeklyDelta)}`}
      >
        {days.map((d) => (
          <List.Item
            key={d.day.toISOString()}
            title={formatDayLabel(d.day)}
            accessories={[
              ...(d.leave ? [{ text: d.holiday ?? d.leave }] : []),
              ...(dayKey(d.day) > dayKey(now)
                ? [{ text: `Target ${msToClock(d.targetMs)}` }]
                : [
                    { text: msToClock(d.summary.totals.net) },
                    { text: d.credit !== d.delta ? `${msToClock(-d.delta)} left` : formatDelta(d.delta) },
                  ]),
            ]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.Push
                    title="Details"
                    target={
                      <Detail
                        markdown={`# ${formatDayLabel(d.day)}\n\nWork: ${msToClock(d.summary.totals.work)}\nBreaks: ${msToClock(
                          d.summary.totals.breaks,
                        )}\nNet: ${msToClock(d.summary.totals.net)}\nTarget: ${msToClock(d.targetMs)}\nCounted so far: ${formatDelta(d.credit)}`}
                      />
                    }
                  />
                  {d.isWorkDay ? (
                    <LeaveActions date={dayKey(d.day)} current={data.calendar.leave[dayKey(d.day)]} refresh={refresh} />
                  ) : null}
                </ActionPanel.Section>
                {weekNavigationActions}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {!days.length ? (
        <List.EmptyView
          title={`Week of ${formatDayLabel(weekStart)}`}
          description="No scheduled hours or recorded work"
          actions={<ActionPanel>{weekNavigationActions}</ActionPanel>}
        />
      ) : null}
    </List>
  );
}
