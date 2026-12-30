import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { formatWhen, openNote } from "../utils/format";
import {
  emptyState,
  maintenanceActions,
  openCommand,
  recoveryAction,
  staleTooltip,
  useWidgetData,
} from "../utils/widget";
import { loadTalkTimeCard } from "../utils/widgetData";

/** At or above this share you did most of the talking, and the ring turns orange. */
const TALKED_MOST = 0.6;

const minutes = (ms: number) => Math.max(1, Math.round(ms / 60_000));
const percent = (share: number) => `${Math.round(share * 100)}%`;
const shareColor = (share: number) => (share >= TALKED_MOST ? Color.Orange : Color.Blue);

export default function TalkTime() {
  const { data, isLoading, error, signedOut, revalidate } = useWidgetData(loadTalkTimeCard, []);
  const meetings = data?.meetings ?? [];
  const state = { signedOut, error, hasContent: meetings.length > 0, revalidate };

  const mine = meetings.reduce((sum, meeting) => sum + meeting.mineMs, 0);
  const total = meetings.reduce((sum, meeting) => sum + meeting.mineMs + meeting.othersMs, 0);
  const overall = total > 0 ? mine / total : 0;
  const notes = [
    data?.oneSided ? `${data.oneSided} in-person meeting${data.oneSided === 1 ? "" : "s"} left out` : undefined,
    data?.failed ? `${data.failed} transcript${data.failed === 1 ? "" : "s"} couldn't load` : undefined,
    staleTooltip(error),
  ].filter(Boolean);
  const stale = !!error || !!data?.failed;

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {recoveryAction(state)}
          {data?.latestNoteId ? (
            <Action title="Open Latest Meeting" icon={Icon.Document} onAction={() => openNote(data.latestNoteId!)} />
          ) : null}
          <Action title="Search Notes" icon={Icon.MagnifyingGlass} onAction={() => openCommand("search-notes")} />
          {maintenanceActions(state)}
        </ActionPanel>
      }
    >
      {emptyState(state, "talk time", {
        title: "No calls in the last 7 days",
        subtitle: data?.oneSided
          ? "Talk time needs call audio; in person, everyone is on your mic"
          : "Calls you take notes on in Granola show up here",
      })}
      {meetings.length > 1 ? (
        // The week first, so the narrowest card shows the overall picture.
        <Widget.Gauges.Item
          // Only the newest calls are looked at, so say "recent" when that left some of the week out.
          title={data?.wholeWeek === false ? "Recent Calls" : "Last 7 Days"}
          subtitle={`${meetings.length} calls`}
          value={percent(overall)}
          fraction={overall}
          color={shareColor(overall)}
          isStale={stale}
          tooltip={[`You spoke ${minutes(mine)} of ${minutes(total)} minutes`, ...notes].join(" · ")}
        />
      ) : null}
      {meetings.map((meeting) => {
        const share = meeting.mineMs / (meeting.mineMs + meeting.othersMs);
        return (
          <Widget.Gauges.Item
            key={meeting.id}
            id={meeting.id}
            actions={
              <ActionPanel>
                <Action title="Open Note in Granola" icon={Icon.Document} onAction={() => openNote(meeting.id)} />
              </ActionPanel>
            }
            title={meeting.title}
            subtitle={formatWhen(meeting.date)}
            value={percent(share)}
            fraction={share}
            color={shareColor(share)}
            // With a single call there's no week gauge to carry the stale mark, so this one does.
            isStale={stale && meetings.length === 1}
            tooltip={[
              `You spoke ${minutes(meeting.mineMs)} of ${minutes(meeting.mineMs + meeting.othersMs)} minutes`,
              ...(meetings.length === 1 ? notes : []),
            ].join(" · ")}
          />
        );
      })}
    </Widget.Gauges>
  );
}
