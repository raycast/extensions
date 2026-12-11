import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { fetchAllPages } from "./api";
import { endpoints } from "./constants";
import { getDashboardListUrl } from "./format";
import { OnCallScheduleItem, OnCallShift } from "./interface";
import { getTeamId, hasSeveralTeams } from "./team";
import { getErrorMessage } from "./utils";
import {
  formatShiftTime,
  getCurrentShift,
  getScheduleName,
  getUpcomingShifts,
  getUserLabel,
  getUserName,
  sortSchedules,
} from "./widget-data";

// How far ahead to show shifts. The API allows up to 31 days.
const DAYS_AHEAD = 14;

// The team is only there so that each team's schedules are cached separately
async function loadSchedules(...[daysAhead]: [daysAhead: number, teamId: string]) {
  const from = new Date();
  const to = new Date(from.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  const range = `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;

  return sortSchedules(await fetchAllPages<OnCallScheduleItem>(`${endpoints.onCallSchedules}?${range}`));
}

export default function OnCallScheduleCommand() {
  const {
    data: schedules = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(loadSchedules, [DAYS_AHEAD, getTeamId()], {
    keepPreviousData: true,
  });
  const [scheduleId, setScheduleId] = useState("all");

  const now = Date.now();
  const visibleSchedules = schedules.filter((schedule) => scheduleId === "all" || schedule.id === scheduleId);
  const current = visibleSchedules.map((schedule) => ({ schedule, shift: getCurrentShift(schedule, now) }));
  const upcoming = visibleSchedules
    .flatMap((schedule) => getUpcomingShifts(schedule, now).map((shift) => ({ schedule, shift })))
    .sort((a, b) => new Date(a.shift.starts_at).getTime() - new Date(b.shift.starts_at).getTime());

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search by person or schedule"
      searchBarAccessory={
        schedules.length > 1 ? (
          <List.Dropdown tooltip="Filter by Schedule" onChange={setScheduleId}>
            <List.Dropdown.Item title="All Schedules" value="all" />
            <List.Dropdown.Section>
              {schedules.map((schedule) => (
                <List.Dropdown.Item
                  key={schedule.id}
                  title={
                    hasSeveralTeams(schedules) && schedule.attributes.team_name
                      ? `${getScheduleName(schedule)} (${schedule.attributes.team_name})`
                      : getScheduleName(schedule)
                  }
                  value={schedule.id}
                />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {error && schedules.length === 0 ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Couldn't Load On-Call Schedules"
          description={getErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Calendar}
          title="No On-Call Schedules"
          description="Set up an on-call schedule in Better Stack to see who's on call."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open in Better Stack" url={getDashboardListUrl("oncalls")} />
            </ActionPanel>
          }
        />
      )}

      <List.Section title="On Call Now">
        {current.map(({ schedule, shift }) => (
          <Shift
            key={schedule.id}
            schedule={schedule}
            shift={shift}
            now={now}
            isCurrent
            showSchedule={visibleSchedules.length > 1}
            showTeam={hasSeveralTeams(schedules)}
            onRefresh={revalidate}
          />
        ))}
      </List.Section>
      <List.Section title="Upcoming" subtitle={`Next ${DAYS_AHEAD} days`}>
        {upcoming.map(({ schedule, shift }) => (
          <Shift
            key={`${schedule.id}-${shift.starts_at}`}
            schedule={schedule}
            shift={shift}
            now={now}
            showSchedule={visibleSchedules.length > 1}
            showTeam={hasSeveralTeams(schedules)}
            onRefresh={revalidate}
          />
        ))}
      </List.Section>
    </List>
  );
}

function Shift({
  schedule,
  shift,
  now,
  isCurrent,
  showSchedule,
  showTeam,
  onRefresh,
}: {
  schedule: OnCallScheduleItem;
  shift?: OnCallShift;
  now: number;
  isCurrent?: boolean;
  showSchedule: boolean;
  showTeam: boolean;
  onRefresh: () => void;
}) {
  const users = shift?.users ?? [];
  const names = users.map(getUserLabel);
  const phoneNumbers = users.flatMap((user) => user.phone_numbers ?? []);

  return (
    <List.Item
      icon={{
        source: users.length > 1 ? Icon.TwoPeople : Icon.Person,
        tintColor: !isCurrent ? Color.SecondaryText : users.length === 0 ? Color.Red : Color.Green,
      }}
      title={names.length > 0 ? names.join(", ") : "No One on Call"}
      subtitle={
        showSchedule
          ? [getScheduleName(schedule), showTeam && schedule.attributes.team_name].filter(Boolean).join(" · ")
          : undefined
      }
      keywords={[
        getScheduleName(schedule),
        ...users.map((user) => user.email),
        ...(users.some((user) => user.on_holiday) ? ["holiday"] : []),
      ]}
      accessories={[
        ...(shift?.override
          ? [{ tag: { value: "Override", color: Color.Orange }, tooltip: "Covering instead of the rotation" }]
          : []),
        ...(shift
          ? [
              {
                text: isCurrent
                  ? `until ${formatShiftTime(shift.ends_at, now)}`
                  : `${formatShiftTime(shift.starts_at, now)} – ${formatShiftTime(shift.ends_at, now)}`,
                tooltip: `${new Date(shift.starts_at).toLocaleString()} – ${new Date(shift.ends_at).toLocaleString()}`,
              },
            ]
          : []),
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {users.map((user) => (
              <Action.CopyToClipboard
                key={user.id}
                title={users.length > 1 ? `Copy E-Mail of ${getUserName(user)}` : "Copy E-Mail"}
                content={user.email}
              />
            ))}
            {phoneNumbers.length > 0 && <Action.CopyToClipboard title="Copy Phone Number" content={phoneNumbers[0]} />}
            <Action.OpenInBrowser
              title="Open in Better Stack"
              icon="command-icon.png"
              url={getDashboardListUrl("oncalls", schedule.attributes.team_id)}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
