import { Icon, MenuBarExtra, open, openExtensionPreferences, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import { launchSearchTasks, launchSearchTimers } from "./components/launch-command";
import { useRecentTimers, useTasks, useTimerStatus } from "./components/use-tasks";
import { getApiKey } from "./lib/api-key";
import { API_KEYS_URL, createClient, taskUrl, unwrap } from "./lib/api";
import { deadlineLabel, findTask, recentTimerTasks, taskTitle, taskTotalSeconds } from "./lib/tasks";
import { elapsedSeconds, formatDuration, secondsToday } from "./lib/time";

const MAX_TASKS = 8;
const MAX_BAR_TITLE = 24;
const MAX_MENU_TITLE = 48;

function shorten(text: string, max = MAX_BAR_TITLE) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function TimerMenu({ apiKey }: { apiKey: string }) {
  const client = createClient(apiKey);
  const status = useTimerStatus(client);
  const { tasksById, isLoading, revalidate: revalidateTasks } = useTasks(client, { includeDone: false });
  const timers = useRecentTimers(client);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(tick);
  }, []);

  const running = status.data?.running;
  const runningTask = findTask(tasksById, running?.task_id);
  const runningSeconds = running ? elapsedSeconds(running, now) : 0;
  const runningTotal = taskTotalSeconds(runningTask, runningSeconds);
  const workedToday = (status.data?.worked_today ?? 0) + (running ? secondsToday(running, now) : 0);
  const recentTasks = recentTimerTasks(timers.data ?? [], tasksById, { max: MAX_TASKS, excludeId: running?.task_id });

  const run = async (action: () => Promise<unknown>, done: string, failure: string) => {
    try {
      await status.mutate(action());
      await Promise.all([timers.revalidate(), revalidateTasks()]);
      await showHUD(done);
    } catch (error) {
      await showFailureToast(error, { title: failure });
    }
  };

  return (
    <MenuBarExtra
      icon="extension-icon.png"
      title={
        running
          ? `${formatDuration(runningTotal)} ${shorten(runningTask ? taskTitle(runningTask) : "")}`.trim()
          : undefined
      }
      tooltip={running ? "PerspecTask timer running" : "PerspecTask"}
      isLoading={status.isLoading || isLoading || timers.isLoading}
    >
      {status.error && !status.data && (
        <MenuBarExtra.Item
          icon={Icon.Warning}
          title="Could not load the timer"
          subtitle={status.error.message}
          onAction={openExtensionPreferences}
        />
      )}
      {running && (
        <MenuBarExtra.Section title="Running">
          <MenuBarExtra.Item
            icon={Icon.Stopwatch}
            title={runningTask ? shorten(taskTitle(runningTask), MAX_MENU_TITLE) : "Running timer"}
            subtitle={formatDuration(runningTotal)}
            tooltip="Open in PerspecTask"
            onAction={() => open(taskUrl(running.task_id))}
          />
          <MenuBarExtra.Item
            icon={Icon.Stop}
            title="Stop Timer"
            onAction={() => run(() => unwrap(client.timers.stop()), "Timer stopped", "Could not stop the timer")}
          />
        </MenuBarExtra.Section>
      )}
      {recentTasks.length > 0 && (
        <MenuBarExtra.Section title="Start a Timer">
          {recentTasks.map((task) => (
            <MenuBarExtra.Item
              key={task.id}
              icon={Icon.Play}
              title={shorten(taskTitle(task), MAX_MENU_TITLE)}
              tooltip={taskTitle(task)}
              subtitle={task.deadline ? deadlineLabel(task.deadline) : undefined}
              onAction={() =>
                run(
                  () => unwrap(client.timers.start(task.id as string)),
                  `Timer started on ${taskTitle(task)}`,
                  "Could not start the timer",
                )
              }
            />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item icon={Icon.Clock} title="Tracked Today" subtitle={formatDuration(workedToday)} />
        <MenuBarExtra.Item icon={Icon.MagnifyingGlass} title="Search Tasks" onAction={() => launchSearchTasks()} />
        <MenuBarExtra.Item icon={Icon.List} title="Search Timers" onAction={() => launchSearchTimers()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

export default function Command() {
  const apiKey = getApiKey();
  if (!apiKey) {
    return (
      <MenuBarExtra icon="extension-icon.png" tooltip="PerspecTask">
        <MenuBarExtra.Item title="Add your PerspecTask API key" onAction={() => open(API_KEYS_URL)} />
      </MenuBarExtra>
    );
  }
  return <TimerMenu apiKey={apiKey} />;
}
