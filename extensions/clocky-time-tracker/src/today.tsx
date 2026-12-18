import { List, ActionPanel, Action, Icon } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { trackingActions, trackingStatus } from "./tracking";
import { LeaveActions } from "./leave-actions";
import { useClocky, useNow } from "./use-clocky";
import {
  dayKey,
  formatDayLabel,
  formatDelta,
  formatTimeAt,
  getDaySummary,
  getDayTarget,
  getEstimatedWorkEnd,
  isSessionPaused,
  getActiveSession,
  msToClock,
  sameDay,
} from "./utils";

export default function Command() {
  const { data, refresh, error } = useClocky();
  const now = useNow();
  const [selected, setReferenceDate] = useState<Date>();
  if (!data || error)
    return (
      <List searchBarPlaceholder="Filter sessions by time" isLoading={!error}>
        <List.EmptyView title={error ?? "Loading…"} />
      </List>
    );
  const referenceDate = selected ?? now;
  const isToday = sameDay(referenceDate.toISOString(), now);
  const nowIso = now.toISOString();
  const status = trackingStatus(data.settings, data.tracking, now);
  const hint = isToday && status.settings.enabled ? ` · Automatic · ${status.message}` : "";
  const { slices, totals } = getDaySummary(data.sessions, referenceDate, nowIso);
  const { targetMs, leave, isWorkDay, holiday } = getDayTarget(referenceDate, data.calendar);
  const delta = totals.net - targetMs;
  const activeSlice = slices.find((slice) => !slice.session.end);
  const workEnd =
    isToday && activeSlice && !isSessionPaused(activeSlice.session)
      ? getEstimatedWorkEnd(now, totals.net, targetMs)
      : null;

  const goToPreviousDay = () => {
    const previous = new Date(referenceDate);
    previous.setDate(previous.getDate() - 1);
    setReferenceDate(previous);
  };

  const goToNextDay = () => {
    const next = new Date(referenceDate);
    next.setDate(next.getDate() + 1);
    setReferenceDate(next);
  };

  const dayNavigationActions = (
    <>
      <ActionPanel.Section>
        <Action title="Previous Day" icon={Icon.ArrowLeft} onAction={goToPreviousDay} />
        <Action title="Next Day" icon={Icon.ArrowRight} onAction={goToNextDay} />
        {isWorkDay ? (
          <LeaveActions
            date={dayKey(referenceDate)}
            current={data.calendar.leave[dayKey(referenceDate)]}
            refresh={refresh}
          />
        ) : null}
      </ActionPanel.Section>
      {isToday && (
        <ActionPanel.Section title="Automatic Tracking">
          {trackingActions(status, getActiveSession(data.sessions)).map((action) => (
            <Action
              key={action.title}
              title={action.title}
              icon={Icon.Clock}
              onAction={async () => {
                try {
                  await action.run();
                } catch (reason) {
                  await showFailureToast(reason, { title: "Could not update tracking" });
                }
                await refresh();
              }}
            />
          ))}
        </ActionPanel.Section>
      )}
    </>
  );

  const sectionTitle = isToday
    ? `Today - ${msToClock(totals.net)} net`
    : `${formatDayLabel(referenceDate)} - ${msToClock(totals.net)} net`;

  return (
    <List searchBarPlaceholder="Filter sessions by time">
      <List.Section
        title={sectionTitle}
        subtitle={`Work ${msToClock(totals.work)} | Breaks ${msToClock(totals.breaks)} | ${dayKey(referenceDate) > dayKey(now) ? `Target ${msToClock(targetMs)}` : `Delta ${formatDelta(delta)}`}${
          workEnd ? ` | Estimated end: ${formatTimeAt(workEnd)}` : ""
        }${leave ? " | " + (holiday ?? leave) : ""}${hint}`}
      >
        {slices.map((slice) => {
          const session = slice.session;
          const startLabel = formatTimeAt(slice.start);
          const endLabel = !session.end && slice.end.getTime() === now.getTime() ? "Now" : formatTimeAt(slice.end);
          const title = `${startLabel} - ${endLabel}`;
          const subtitle = `${msToClock(slice.net)} net | ${msToClock(slice.breaks)} breaks`;
          const accessories = [
            ...(session.automatic ? [{ text: "Automatic" }] : []),
            ...(session.end ? [] : [{ text: "Active" }]),
          ];
          return (
            <List.Item
              key={session.id}
              icon={Icon.Clock}
              title={title}
              subtitle={subtitle}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action.CopyToClipboard title="Copy Start" content={session.start} />
                    {session.end ? <Action.CopyToClipboard title="Copy End" content={session.end} /> : null}
                  </ActionPanel.Section>
                  {dayNavigationActions}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      <List.EmptyView
        title={`${formatDayLabel(referenceDate)} · ${holiday ?? leave ?? "No sessions"}`}
        description={`Target ${msToClock(targetMs)}${hint}`}
        icon={Icon.Clock}
        actions={<ActionPanel>{dayNavigationActions}</ActionPanel>}
      />
    </List>
  );
}
