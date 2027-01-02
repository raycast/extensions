import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { withAccountCheck } from "../components/with-account-check";
import {
  emptyText,
  OpenWeekAction,
  RefreshAction,
  reloadAfter,
  shownItems,
  staleAccessories,
  WidgetActions,
} from "../components/widget-actions";
import {
  DayTasks,
  getActiveTimers,
  getTasksForDay,
  getTasksForWeek,
  withActiveTimers,
} from "../lib/sunsama-client";
import { dayLabel, todayString } from "../lib/date";
import { PRIORITIES } from "../lib/priority";
import { taskActions } from "../lib/task-actions";
import { formatDuration } from "../lib/time";
import { taskUrl, workspaceSlug } from "../lib/urls";
import { Task } from "../lib/types";
import { parseWeekStart, weekStart, widgetTasks } from "../lib/week";
import { useAccountPromise } from "../lib/use-account-promise";

/** Tasks and timers together, so the card is saved with both in place. */
async function load(range: string, day: string): Promise<DayTasks[]> {
  const [days, timers] = await Promise.all([
    range === "today"
      ? getTasksForDay(day).then((d) => [d])
      : getTasksForWeek(day),
    getActiveTimers(),
  ]);
  return days.map((d) => ({ ...d, tasks: withActiveTimers(d.tasks, timers) }));
}

function accessories(task: Task): Widget.Accessory[] {
  const items: Widget.Accessory[] = [];
  if (task.priority) {
    items.push({
      icon: {
        source: Icon.Exclamationmark,
        tintColor: PRIORITIES[task.priority].color,
      },
      tooltip: `Priority: ${PRIORITIES[task.priority].title}`,
    });
  }
  if (task.parallel) items.push({ icon: Icon.Shuffle, tooltip: "Parallel" });
  if (task.timeEstimate) {
    items.push({
      text: formatDuration(task.timeEstimate),
      tooltip: "Planned time",
    });
  }
  return items;
}

function TasksWidget() {
  const { range, workspaceUrl, useDeepLinks, weekStartsOn } =
    getPreferenceValues<Preferences.Widgets.Tasks>();
  const workspace = workspaceSlug(workspaceUrl);
  const today = todayString();
  const from =
    range === "today" ? today : weekStart(today, parseWeekStart(weekStartsOn));

  const { data, isLoading, error, mutate, revalidate } = useAccountPromise(
    load,
    [range, from],
    // A background refresh has nobody to tell; the card itself shows it.
    { onError: () => undefined },
  );
  const actions = taskActions(reloadAfter(mutate, revalidate), () => undefined);

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <WidgetActions error={error} refresh={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        {...emptyText(
          error,
          range === "today" ? "Done for the day" : "Nothing left this week",
        )}
      />
      {widgetTasks(shownItems(data, error), today).map(({ task, day }) => {
        const url = taskUrl(task.id, workspace, useDeepLinks);
        return (
          <Widget.List.Item
            key={task.id}
            id={task.id}
            title={task.title}
            subtitle={range === "today" ? undefined : dayLabel(day, today)}
            icon={
              task.isRunning
                ? { source: Icon.Stopwatch, tintColor: Color.Green }
                : { source: Icon.Circle, tintColor: Color.SecondaryText }
            }
            accessories={[...staleAccessories(error), ...accessories(task)]}
            actions={
              <ActionPanel>
                {/* First, so clicking a row only ever opens something. */}
                {url && (
                  <Action.Open
                    title="Open in Sunsama"
                    icon={Icon.CloudSun}
                    target={url}
                  />
                )}
                <OpenWeekAction />
                {task.isRunning ? (
                  <Action
                    title="Stop Timer"
                    icon={Icon.Stop}
                    onAction={() => actions.onStopTimer(task)}
                  />
                ) : (
                  <Action
                    title="Start Timer"
                    icon={Icon.Stopwatch}
                    onAction={() => actions.onStartTimer(task)}
                  />
                )}
                <Action
                  title="Mark as Completed"
                  icon={Icon.Check}
                  onAction={() => actions.onComplete(task)}
                />
                <Action
                  title={task.parallel ? "Set to Focused" : "Set to Parallel"}
                  icon={task.parallel ? Icon.Headphones : Icon.Shuffle}
                  onAction={() => actions.onSetParallel(task, !task.parallel)}
                />
                <RefreshAction refresh={revalidate} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}

export default withAccountCheck(TasksWidget, <Widget.List isLoading />);
