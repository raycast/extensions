import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchAllPages } from "../api";
import { endpoints } from "../constants";
import { getDashboardListUrl } from "../format";
import { OnCallScheduleItem } from "../interface";
import { getErrorMessage } from "../utils";
import { ActionOpenCommand, ActionRefresh, useRefreshWhileVisible } from "../widget-actions";
import {
  formatShiftTime,
  getCurrentShift,
  getScheduleName,
  getUserLabel,
  getUserName,
  sortSchedules,
} from "../widget-data";

// A widget shows up to twelve items. The On-Call Schedule command lists every schedule.
const WIDGET_ITEM_LIMIT = 12;

export default function OnCallNowWidget() {
  const {
    data: schedules,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(
    // Without a time range, each schedule comes with the shift that's running now
    async () => sortSchedules(await fetchAllPages<OnCallScheduleItem>(endpoints.onCallSchedules)),
    [],
    // Widgets can't show toasts while they load, so the error goes on the card
    { keepPreviousData: true, onError: () => {} },
  );

  useRefreshWhileVisible(revalidate, 300);

  const now = Date.now();

  return (
    <Widget.List
      layout="tiles"
      isLoading={isLoading || (!schedules && !error)}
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

      {(schedules ?? []).slice(0, WIDGET_ITEM_LIMIT).map((schedule) => {
        const shift = getCurrentShift(schedule, now);
        const users = shift?.users ?? [];
        const isEveryoneOnHoliday = users.length > 0 && users.every((user) => user.on_holiday);

        return (
          <Widget.List.Item
            key={schedule.id}
            id={schedule.id}
            icon={{
              source: users.length > 1 ? Icon.TwoPeople : Icon.Person,
              tintColor: users.length === 0 ? Color.Red : isEveryoneOnHoliday ? Color.Orange : Color.Green,
            }}
            title={users.length > 0 ? users.map(getUserLabel).join(", ") : "No One on Call"}
            subtitle={getScheduleName(schedule)}
            accessories={[
              ...(shift
                ? [{ text: `until ${formatShiftTime(shift.ends_at, now)}`, tooltip: "When the shift ends" }]
                : []),
              ...(shift?.override
                ? [{ text: { value: "Override", color: Color.Orange }, tooltip: "Covering instead of the rotation" }]
                : []),
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open in Better Stack"
                  icon="command-icon.png"
                  url={getDashboardListUrl("oncalls", schedule.attributes.team_id)}
                />
                {users.map((user) => (
                  <Action.CopyToClipboard
                    key={user.id}
                    title={users.length > 1 ? `Copy E-Mail of ${getUserName(user)}` : "Copy E-Mail"}
                    content={user.email}
                  />
                ))}
                <ActionOpenCommand title="Open On-Call Schedule" name="on-call-schedule" icon={Icon.Calendar} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
