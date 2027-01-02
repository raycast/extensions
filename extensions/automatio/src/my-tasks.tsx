import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getClient } from "./lib/automatio";
import type { TaskSummary } from "./lib/client";
import { ErrorActions } from "./lib/error-actions";
import { TaskForm } from "./lib/task-form";
import { STATUS, taskUrl } from "./lib/task-status";
import { TaskView } from "./lib/task-view";

const PAGE_SIZE = 25;

export default function Command() {
  const { data, error, isLoading, pagination, revalidate } = usePromise(
    () =>
      async ({ cursor }: { page: number; cursor?: string }) => {
        const { jobs, nextCursor } = await getClient().listTasks({ limit: PAGE_SIZE, cursor });
        return { data: jobs, hasMore: nextCursor !== null, cursor: nextCursor ?? undefined };
      },
    [],
    { failureToastOptions: { title: "Could not load your tasks" } },
  );
  const newTask = (
    <Action.Push
      title="Run New Task"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<TaskForm navigationTitle="Run Task" onStart={revalidate} />}
    />
  );

  return (
    <List isLoading={isLoading} pagination={pagination} searchBarPlaceholder="Filter tasks">
      {error && !data?.length ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Your Tasks"
          description={error.message}
          actions={<ErrorActions error={error} onRetry={revalidate} />}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Stars}
          title={isLoading ? "Loading Tasks" : "No Tasks Found"}
          description={isLoading ? undefined : "Press Return to give the agent a task."}
          actions={<ActionPanel>{newTask}</ActionPanel>}
        />
      )}
      {data?.map((task) => (
        <TaskItem key={task.jobId} task={task} newTask={newTask} onRefresh={revalidate} />
      ))}
    </List>
  );
}

type ItemProps = { task: TaskSummary; newTask: React.ReactNode; onRefresh: () => void };

function TaskItem({ task, newTask, onRefresh }: ItemProps) {
  const title = task.title || "Untitled Task";
  const status = STATUS[task.status];
  return (
    <List.Item
      title={title}
      icon={{ value: status?.icon ?? Icon.Circle, tooltip: status?.label ?? task.status }}
      keywords={status ? [status.label] : undefined}
      accessories={[{ date: new Date(task.createdAt) }]}
      actions={
        <ActionPanel>
          <Action.Push
            title="Show Task"
            icon={Icon.Eye}
            target={<TaskView jobId={task.jobId} title={title} />}
            onPop={onRefresh}
          />
          <Action.OpenInBrowser title="Open in Automatio" url={taskUrl(task.jobId)} />
          <ActionPanel.Section>
            {newTask}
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
