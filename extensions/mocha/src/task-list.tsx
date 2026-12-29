import {
  Action,
  ActionPanel,
  Icon,
  List,
  Toast,
  showToast,
  Color,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { complete, list } from "./api";
import { Task } from "./tasks";
import { explain } from "./feedback";
export function TaskList({ today }: { today: boolean }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const abortable = useRef<AbortController | null>(null);
  // Never persist private task content or show an old list after a failed refresh.
  const { isLoading: loading, revalidate } = usePromise(
    (forToday: boolean) => list(forToday, abortable.current!.signal),
    [today],
    {
      abortable,
      onWillExecute() {
        setTasks([]);
        setError("");
      },
      onData: setTasks,
      onError(e) {
        if (e.name === "AbortError") return;
        const title = explain(e);
        setTasks([]);
        setError(title);
        void showFailureToast(new Error(title), {
          title: "Couldn’t load tasks",
        });
      },
    },
  );
  function reload() {
    if (!saving.current) void revalidate();
  }
  async function finish(task: Task) {
    if (saving.current) return;
    saving.current = true;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Completing task…",
    });
    try {
      await complete(task);
      setTasks((rows) => rows.filter((t) => t.id !== task.id));
      toast.style = Toast.Style.Success;
      toast.title = "Task completed";
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = explain(e);
    } finally {
      saving.current = false;
    }
  }
  const refresh = (
    <Action
      title="Refresh Tasks"
      icon={Icon.RotateClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={reload}
    />
  );
  return (
    <List
      isLoading={loading}
      searchBarPlaceholder={
        today ? "Filter today’s tasks…" : "Search open tasks…"
      }
    >
      {!loading && (
        <List.EmptyView
          icon={error ? Icon.ExclamationMark : Icon.CheckCircle}
          title={
            error
              ? "Couldn’t load tasks"
              : tasks.length
                ? "No matching tasks"
                : today
                  ? "No tasks due today"
                  : "No open tasks"
          }
          description={error || undefined}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      )}
      {tasks.map((task) => {
        const due = task.due_date ? new Date(task.due_date) : null;
        return (
          <List.Item
            key={task.id}
            id={task.id}
            title={task.title}
            icon={{ source: "task-square.svg", tintColor: Color.SecondaryText }}
            accessories={
              due
                ? [
                    {
                      text: due.toLocaleString(undefined, {
                        ...(today ? {} : { month: "short", day: "numeric" }),
                        hour: "numeric",
                        minute: "2-digit",
                      }),
                    },
                  ]
                : []
            }
            actions={
              <ActionPanel>
                <Action
                  title="Complete Task"
                  icon={Icon.CheckCircle}
                  onAction={() => finish(task)}
                />
                {refresh}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
