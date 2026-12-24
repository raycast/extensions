import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  Widget,
} from "@raycast/api";
import { SERVER_UPDATE_TITLE, ServerUpdateRequiredError } from "../api/errors";
import { useHabits } from "../hooks/useHabits";
import { triggerMenuBarRefresh } from "../hooks/useMenuBarConfig";
import { useWidgetData } from "../hooks/useWidgetData";
import { safeText } from "../lib/e2ee";
import { habitTodayState, isHabitDueToday } from "../lib/habits";
import { getHabitStateIcon } from "../lib/ui";
import { getHabitWebUrl } from "../lib/urls";

export default function HabitList() {
  const prefs = getPreferenceValues<Preferences.Widgets.HabitList>();
  const core = useWidgetData(prefs);
  const { partitioner, scope } = core;
  const { habits, records, today, isLoading, error, logHabit, revalidate } =
    useHabits(core.data?.tasks, { silent: true });
  const failed = core.error || error;
  const items =
    !failed && partitioner && scope?.workspaceId
      ? partitioner
          .filterHabits(habits, scope.workspaceId)
          .filter(
            (h) =>
              !h.graduated_at &&
              (!scope.projectId || scope.projectId === h.project_id),
          )
          .map((h) => ({
            h,
            state: habitTodayState(h, today, records.get(h.id)),
            due: isHabitDueToday(h, today, records.get(h.id)),
          }))
          .filter((item) => prefs.filter === "active" || item.due)
          .sort((a, b) => Number(b.due) - Number(a.due))
          .slice(0, 12)
      : [];
  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={core.isLoading || isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Habits"
            icon={Icon.Repeat}
            onAction={() =>
              launchCommand({
                name: "habits",
                type: LaunchType.UserInitiated,
                context: scope?.workspaceId
                  ? {
                      widget: {
                        workspaceId: scope.workspaceId,
                        projectId: scope.projectId,
                        pending: prefs.filter === "pending",
                      },
                    }
                  : undefined,
              })
            }
          />
          <Action
            title="Refresh Habits"
            icon={Icon.ArrowClockwise}
            onAction={async () => {
              await Promise.all([core.revalidate(), revalidate()]);
            }}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          failed instanceof ServerUpdateRequiredError
            ? SERVER_UPDATE_TITLE
            : failed
              ? "Could not load habits"
              : (scope?.error ??
                (prefs.filter === "active"
                  ? "No active habits"
                  : "No pending habits"))
        }
        subtitle={
          !failed && scope?.error
            ? "Configure Widget to change the filter"
            : undefined
        }
      />
      {items.map(({ h, state, due }) => (
        <Widget.List.Item
          key={h.id}
          id={h.id}
          title={safeText(h.untrusted_text.title, "Untitled Habit")}
          icon={getHabitStateIcon(state)}
          actions={
            <ActionPanel>
              {due && (
                <Action
                  title={
                    h.amount
                      ? `Add ${h.step ?? 1} ${safeText(h.untrusted_text.unit)}`.trim()
                      : "Log Done"
                  }
                  icon={Icon.CheckCircle}
                  onAction={async () => {
                    await logHabit(
                      h.id,
                      h.amount ? { amount: h.step ?? 1 } : { state: "done" },
                    );
                    void core.revalidate();
                    triggerMenuBarRefresh();
                  }}
                />
              )}
              <Action.OpenInBrowser
                title="Open Habit"
                url={getHabitWebUrl(prefs.serverUrl, h.id)}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
