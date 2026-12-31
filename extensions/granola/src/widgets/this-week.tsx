import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import {
  emptyState,
  maintenanceActions,
  openCommand,
  recoveryAction,
  staleTooltip,
  useWidgetData,
} from "../utils/widget";
import { formatSince } from "../utils/format";
import { weekBounds } from "../utils/meetings";
import { loadWeekCard } from "../utils/widgetData";

/** "0h", "6.5h", "12h". */
function formatHours(hours: number) {
  if (hours <= 0) return "0h";
  return hours < 10 ? `${Math.round(hours * 10) / 10}h` : `${Math.round(hours)}h`;
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** What New People counted: new means no earlier note or meeting, so it's only as good as how far back notes go. */
function newPeopleDetail(newPeople: number | undefined, since: number | undefined) {
  if (newPeople === undefined) return "Can't tell who's new: your notes loaded don't reach back before this week";
  if (since === undefined) return "People you met for the first time this week";
  return `People you met this week for the first time since ${formatSince(since)}, as far back as your notes loaded`;
}

export default function ThisWeek() {
  const preferences = getPreferenceValues<Preferences.Widgets.ThisWeek>();
  const weekStartsOn = preferences.weekStartsOn === "sunday" ? 0 : 1;
  const hideTeammates = preferences.hideTeammates;
  const budgetValue = Number.parseFloat(preferences.meetingBudget);
  const budget = Number.isFinite(budgetValue) && budgetValue > 0 ? budgetValue : undefined;

  const {
    data: kept,
    isLoading,
    error,
    signedOut,
    revalidate,
  } = useWidgetData(loadWeekCard, [weekStartsOn, hideTeammates]);
  // Numbers kept from last week, when this week's first refresh fails, aren't this week's.
  const data = kept?.weekStart === weekBounds(Date.now(), weekStartsOn).start ? kept : undefined;
  const state = { signedOut, error, hasContent: !!data, revalidate };
  // Numbers kept after a failed refresh get a clock, with why in the tooltip.
  const stale = !!error && !!data;
  const tooltip = (text: string) => (stale ? `${text}. ${staleTooltip(error)}` : text);

  const searchNotes = (
    <Action title="Search Notes" icon={Icon.MagnifyingGlass} onAction={() => openCommand("search-notes")} />
  );
  // Clicking a stat, or its ⌘-number, opens the list behind it.
  const searchPeople = (
    <Action title="Search People" icon={Icon.TwoPeople} onAction={() => openCommand("search-people")} />
  );
  const actions = (
    <ActionPanel>
      {recoveryAction(state)}
      {searchNotes}
      <Action title="Prepare for Next Meeting" icon={Icon.PersonLines} onAction={() => openCommand("meeting-prep")} />
      {maintenanceActions(state)}
    </ActionPanel>
  );

  if (!data) {
    return (
      <Widget.Stats isLoading={isLoading} actions={actions}>
        {emptyState(state, "week", { title: "No meetings yet this week" })}
      </Widget.Stats>
    );
  }

  const total = data.meetingsDone + data.meetingsAhead;
  const hoursTotal = data.hoursDone + data.hoursAhead;
  const hoursColor =
    budget && data.hoursDone > budget ? Color.Red : budget && hoursTotal > budget ? Color.Orange : Color.Purple;
  const hoursDetail = [
    `${formatHours(data.hoursDone)} in meetings so far, ${formatHours(data.hoursAhead)} more scheduled`,
    budget ? `${formatHours(budget)} budget` : undefined,
    data.untimedNotes > 0 ? `${plural(data.untimedNotes, "note")} without meeting times not counted` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {emptyState(state, "week", { title: "No meetings yet this week" })}
      <Widget.Stats.Item
        title="Meetings"
        value={data.meetingsAhead > 0 ? `${data.meetingsDone} of ${total}` : String(data.meetingsDone)}
        fraction={total > 0 ? data.meetingsDone / total : undefined}
        color={Color.Blue}
        isStale={stale}
        tooltip={tooltip(`${data.meetingsDone} done, ${data.meetingsAhead} still to come this week`)}
        id="meetings"
        actions={<ActionPanel>{searchNotes}</ActionPanel>}
      />
      <Widget.Stats.Item
        title="Hours"
        value={formatHours(data.hoursDone)}
        fraction={budget ? Math.min(1, data.hoursDone / budget) : undefined}
        color={hoursColor}
        isStale={stale}
        tooltip={tooltip(hoursDetail)}
      />
      <Widget.Stats.Item
        title="People"
        value={String(data.people)}
        isStale={stale}
        tooltip={tooltip(
          data.teammateDomain ? `People outside ${data.teammateDomain} you met this week` : "People you met this week",
        )}
        id="people"
        actions={<ActionPanel>{searchPeople}</ActionPanel>}
      />
      <Widget.Stats.Item
        title="New People"
        value={data.newPeople === undefined ? "–" : String(data.newPeople)}
        isStale={stale}
        tooltip={tooltip(newPeopleDetail(data.newPeople, data.newPeopleSince))}
        id="new-people"
        actions={<ActionPanel>{searchPeople}</ActionPanel>}
      />
    </Widget.Stats>
  );
}
