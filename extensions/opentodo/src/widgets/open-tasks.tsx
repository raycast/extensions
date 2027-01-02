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
import { getOpenTodoClient } from "../api/instance";
import { setTaskCompletion } from "../lib/work-blocks";
import { triggerMenuBarRefresh } from "../hooks/useMenuBarConfig";
import { clearCompletedFocus } from "../hooks/useWorkspace";
import { useWidgetData } from "../hooks/useWidgetData";
import { getLocalToday, isTaskOverdue } from "../lib/dates";
import { safeText } from "../lib/e2ee";
import { PRIORITY_META } from "../lib/ui";
import { getTaskWebUrl } from "../lib/urls";
import { widgetPlans, widgetTasks } from "../lib/widgets";

export default function OpenTasks() {
  const prefs = getPreferenceValues<Preferences.Widgets.OpenTasks>();
  const { data, partitioner, scope, isLoading, error, mutate, revalidate } =
    useWidgetData(prefs);
  const today = getLocalToday();
  const tasks =
    data && partitioner && scope?.workspaceId && !error
      ? partitioner.filterTasks(data.tasks, scope.workspaceId)
      : [];
  const plans = widgetPlans(tasks, data?.workspaces ?? [], prefs.period, today);
  const items = widgetTasks(tasks, prefs.period, today, {
    projectId: scope?.projectId,
    plans,
  });
  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open My Tasks"
            icon={Icon.List}
            onAction={() =>
              launchCommand({
                name: "my-tasks",
                type: LaunchType.UserInitiated,
                context: scope?.workspaceId
                  ? {
                      view: "widget",
                      widget: {
                        workspaceId: scope.workspaceId,
                        projectId: scope.projectId,
                        period: prefs.period,
                      },
                    }
                  : undefined,
              })
            }
          />
          <Action
            title="Refresh Tasks"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          error instanceof ServerUpdateRequiredError
            ? SERVER_UPDATE_TITLE
            : error
              ? "Could not load tasks"
              : (scope?.error ?? "No open tasks")
        }
        subtitle={
          !error && scope?.error
            ? "Configure Widget to change the filter"
            : undefined
        }
      />
      {items.map((task) => {
        const overdue = isTaskOverdue(task, today);
        const scheduled = plans.get(task.id)?.first ?? task.due;
        const date = scheduled?.date ?? task.deadline;
        const priority = PRIORITY_META[task.priority ?? 4] ?? PRIORITY_META[4];
        const label = date && date !== today ? date.slice(5) : scheduled?.time;
        return (
          <Widget.List.Item
            key={task.id}
            id={task.id}
            title={safeText(task.title, "Untitled Task")}
            icon={{
              value: {
                source: overdue ? Icon.ExclamationMark : Icon.Circle,
                tintColor: overdue ? PRIORITY_META[1].color : priority.color,
              },
              tooltip: overdue ? "Overdue" : priority.label,
            }}
            accessories={label ? [{ text: label }] : undefined}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Task"
                  url={getTaskWebUrl(prefs.serverUrl, task.id)}
                />
                <Action
                  title="Refresh Tasks"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
                <Action
                  title="Complete Task"
                  icon={Icon.CheckCircle}
                  onAction={async () => {
                    const client = getOpenTodoClient();
                    await mutate(setTaskCompletion(client, task, Date.now()), {
                      optimisticUpdate: (prev) =>
                        prev && {
                          ...prev,
                          tasks: prev.tasks.filter((t) => t.id !== task.id),
                        },
                      rollbackOnError: true,
                    });
                    await clearCompletedFocus(task.id, client.scope);
                    triggerMenuBarRefresh();
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
