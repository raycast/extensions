import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import { ApiKeyRequired } from "./components/api-key-required";
import { launchCreateTask } from "./components/launch-command";
import { ListLoadError } from "./components/load-error";
import { statusIcon, TaskContext, TaskListItem } from "./components/task-views";
import { useTasks, useTimerStatus } from "./components/use-tasks";
import { ClientProps, withApiKey } from "./components/with-api-key";
import { APP_URL, PerspecTaskApiError } from "./lib/api";
import { filterTasks, groupByPerspective, TASK_FILTERS, TaskFilter, TaskStatus } from "./lib/tasks";

function SearchTasks({ client }: ClientProps) {
  const [filter, setFilter] = useState<TaskFilter>("open");
  const { tasks, tasksById, isLoading, error, revalidate } = useTasks(client);
  const timer = useTimerStatus(client);

  if (error instanceof PerspecTaskApiError && error.isAuthError) {
    return <ApiKeyRequired reason={error.message} />;
  }

  const groups = groupByPerspective(filterTasks(tasks, filter));
  const context: TaskContext = {
    client,
    tasksById,
    runningTaskId: timer.data?.running?.task_id,
    refresh: () => {
      revalidate();
      timer.revalidate();
    },
  };

  return (
    <List
      isLoading={isLoading || timer.isLoading}
      isShowingDetail={groups.length > 0}
      searchBarPlaceholder="Search tasks"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter tasks" storeValue onChange={(value) => setFilter(value as TaskFilter)}>
          {TASK_FILTERS.map((option) => (
            <List.Dropdown.Item
              key={option.value}
              title={option.title}
              value={option.value}
              icon={
                option.value === "all" ||
                option.value === "scheduled" ||
                option.value === "open" ||
                option.value === "overdue" ||
                option.value === "done"
                  ? undefined
                  : statusIcon(option.value as TaskStatus)
              }
            />
          ))}
        </List.Dropdown>
      }
    >
      {error && tasks.length === 0 ? (
        <ListLoadError title="Could not load your tasks" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.CheckList}
          title={filter === "open" ? "Nothing open" : "No tasks here"}
          description="Create one with Create Task."
          actions={
            <ActionPanel>
              <Action title="Create Task" icon={Icon.Plus} onAction={() => launchCreateTask()} />
              <Action.OpenInBrowser title="Open PerspecTask" url={APP_URL} />
            </ActionPanel>
          }
        />
      )}
      {groups.map((group) => (
        <List.Section key={group.perspective} title={group.title} subtitle={String(group.tasks.length)}>
          {group.tasks.map((task) => (
            <TaskListItem key={task.id} task={task} context={context} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

export default withApiKey(SearchTasks);
