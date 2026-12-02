import {
  Action,
  ActionPanel,
  Icon,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { request, type Task } from "./api";

type TimeEntry = {
  id: string;
  taskId: string;
  taskTitle: string;
  startedAt: number;
  endedAt?: number | null;
  minutes: number;
};

type RunningEntryResponse = {
  entry: TimeEntry | null;
  serverTime: number;
};

function elapsed(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours ? `${hours}h ${remainder}m` : `${remainder}m`;
}

export default function TimeTracking() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [entry, setEntry] = useState<TimeEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [serverOffset, setServerOffset] = useState(0);

  async function refresh() {
    setLoading(true);
    try {
      const taskResponse = await request<{ tasks: Task[] }>("/tasks", {});
      const timerResponse = await request<RunningEntryResponse>(
        "/time-entries/running",
        {},
      );
      setTasks(
        taskResponse.tasks.filter(
          (task) => !task.completed_at && !task.deleted_at,
        ),
      );
      setEntry(timerResponse.entry);
      setServerOffset(timerResponse.serverTime - Date.now());
    } catch (error) {
      setTasks([]);
      setEntry(null);
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Load Time Tracking",
        message: String(error),
        primaryAction: {
          title: "Open Preferences",
          onAction: () => void openExtensionPreferences(),
        },
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    const sync = setInterval(() => void refresh(), 30_000);
    return () => {
      clearInterval(tick);
      clearInterval(sync);
    };
  }, []);

  async function start(task: Task) {
    if (entry?.taskId === task.id) return;
    if (
      entry &&
      !(await confirmAlert({
        title: "Switch Tracked Task?",
        message: `Starting “${task.title}” will stop tracking “${entry.taskTitle}”.`,
        primaryAction: { title: "Switch Task" },
      }))
    ) {
      return;
    }
    try {
      await request<TimeEntry>("/time-entries", {
        method: "POST",
        body: JSON.stringify({
          taskId: task.id,
          ...(entry && { stopRunning: true }),
        }),
      });
      await showToast({
        style: Toast.Style.Success,
        title: "Time Tracking Started",
        message: task.title,
      });
      await refresh();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Start Time Tracking",
        message: String(error),
      });
    }
  }

  async function stop() {
    try {
      await request<TimeEntry>("/time-entries/stop", { method: "POST" });
      await showToast({
        style: Toast.Style.Success,
        title: "Time Tracking Stopped",
      });
      await refresh();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Stop Time Tracking",
        message: String(error),
      });
    }
  }

  const currentTime = now + serverOffset;

  return (
    <List isLoading={loading} searchBarPlaceholder="Find a Task to Track">
      <List.EmptyView title="No Open Tasks" />
      {entry && (
        <List.Section title="Currently Tracking">
          <List.Item
            id="running-entry"
            title={entry.taskTitle}
            subtitle={`Started ${new Date(entry.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}
            accessories={[
              {
                text: elapsed(
                  Math.max(
                    entry.minutes,
                    Math.floor((currentTime - entry.startedAt) / 60_000),
                  ),
                ),
              },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Stop Tracking"
                  icon={Icon.Stop}
                  onAction={stop}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  onAction={refresh}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title="Open Tasks">
        {tasks.map((task) => (
          <List.Item
            key={task.id}
            title={task.title}
            subtitle={task.description}
            accessories={
              entry?.taskId === task.id ? [{ text: "Tracking" }] : []
            }
            actions={
              <ActionPanel>
                <Action
                  title={
                    entry?.taskId === task.id
                      ? "Currently Tracking"
                      : "Start Tracking"
                  }
                  icon={Icon.Play}
                  onAction={() => start(task)}
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  onAction={refresh}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
