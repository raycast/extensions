import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchAllPages } from "../api";
import { endpoints } from "../constants";
import { getDashboardListUrl } from "../format";
import { OnCallScheduleItem } from "../interface";
import { getErrorMessage } from "../utils";
import { ActionOpenCommand, ActionRefresh, useRefreshWhileVisible } from "../widget-actions";
import {
  describeOnCallRow,
  formatHandover,
  getOnCallRows,
  getScheduleName,
  getUserLabel,
  getUserName,
  hasSeveralTeams,
  sortSchedules,
} from "../widget-data";

// A widget shows up to twelve items. The On-Call Schedule command lists everything.
const WIDGET_ITEM_LIMIT = 12;
// How far ahead to look for the shifts that come after the current one
const DAYS_AHEAD = 14;

async function loadSchedules() {
  const from = new Date();
  const to = new Date(from.getTime() + DAYS_AHEAD * 24 * 60 * 60 * 1000);
  const range = `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;

  return sortSchedules(await fetchAllPages<OnCallScheduleItem>(`${endpoints.onCallSchedules}?${range}`));
}

export default function OnCallNowWidget() {
  const {
    data: schedules,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(
    loadSchedules,
    [],
    // Widgets can't show toasts while they load, so the error goes on the card
    { keepPreviousData: true, onError: () => {} },
  );

  useRefreshWhileVisible(revalidate, 300);

  const now = Date.now();
  const rows = getOnCallRows(schedules ?? [], now, WIDGET_ITEM_LIMIT);
  const hasSeveralSchedules = (schedules ?? []).length > 1;
  const showTeam = hasSeveralTeams(schedules ?? []);

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <ActionOpenCommand title="Open On-Call Schedule" name="on-call-schedule" icon={Icon.Calendar} />
          <Action.OpenInBrowser
            title="Open in Better Stack"
            icon="command-icon.png"
            url={getDashboardListUrl("oncalls")}
          />
          <ActionRefresh onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error && !schedules ? (
        <Widget.EmptyState title="Couldn't Load On-Call" subtitle={getErrorMessage(error)} />
      ) : (
        <Widget.EmptyState title="No On-Call Schedules" subtitle="Set one up in Better Stack" />
      )}

      {rows.map((row) => {
        const users = row.shift?.users ?? [];
        const isEveryoneOnHoliday = users.length > 0 && users.every((user) => user.on_holiday);
        // The icon says when: a person is on call now (green, orange when they're away, red when it's nobody),
        // an arrow is up next on that schedule, and a clock is later
        const when = {
          current: {
            tooltip: "Now",
            source: users.length > 1 ? Icon.TwoPeople : Icon.Person,
            tintColor: users.length === 0 ? Color.Red : isEveryoneOnHoliday ? Color.Orange : Color.Green,
          },
          next: { tooltip: "Up next", source: Icon.ArrowRightCircle, tintColor: Color.Blue },
          later: { tooltip: "Later", source: Icon.Clock, tintColor: Color.SecondaryText },
        }[row.state];

        return (
          <Widget.List.Item
            key={row.id}
            id={row.id}
            icon={{ value: { source: when.source, tintColor: when.tintColor }, tooltip: when.tooltip }}
            title={users.length > 0 ? users.map(getUserLabel).join(", ") : "No One on Call"}
            // The times are a hover away, so the row stays short enough to read at any width
            accessories={[
              // The one label on the card: when the next person takes over
              ...(row.state === "next" && row.shift
                ? [{ text: formatHandover(row.shift.starts_at, now), tooltip: "When they take over" }]
                : []),
              // The team sits at the end of the row, and only when the schedules belong to different teams
              ...(showTeam && row.schedule.attributes.team_name ? [{ text: row.schedule.attributes.team_name }] : []),
              ...(row.shift?.override
                ? [
                    {
                      icon: { source: Icon.Switch, tintColor: Color.Orange },
                      tooltip: "Covering instead of the rotation",
                    },
                  ]
                : []),
              {
                icon: Icon.Calendar,
                // With several schedules, the tooltip also says which one the row is for
                tooltip: hasSeveralSchedules
                  ? `${getScheduleName(row.schedule)}: ${describeOnCallRow(row, now)}`
                  : describeOnCallRow(row, now),
              },
            ]}
            actions={
              <ActionPanel>
                <ActionOpenCommand title="Open On-Call Schedule" name="on-call-schedule" icon={Icon.Calendar} />
                <Action.OpenInBrowser
                  title="Open in Better Stack"
                  icon="command-icon.png"
                  url={getDashboardListUrl("oncalls", row.schedule.attributes.team_id)}
                />
                {users.map((user) => (
                  <Action.CopyToClipboard
                    key={user.id}
                    title={users.length > 1 ? `Copy E-Mail of ${getUserName(user)}` : "Copy E-Mail"}
                    content={user.email}
                  />
                ))}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
