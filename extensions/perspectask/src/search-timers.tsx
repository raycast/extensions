import type { Timer } from "@perspectask/sdk";
import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { ApiKeyRequired } from "./components/api-key-required";
import { ListLoadError } from "./components/load-error";
import { runWithToast } from "./components/run";
import { useTasks, useTimerStatus } from "./components/use-tasks";
import { ClientProps, withApiKey } from "./components/with-api-key";
import { PerspecTaskApiError, accountKey, clientFor, taskUrl, unwrap } from "./lib/api";
import { findTask, taskTitle } from "./lib/tasks";
import { elapsedSeconds, formatDuration, secondsToday, validateTimerEdit } from "./lib/time";
import type PerspecTask from "@perspectask/sdk";

const LIMIT = 100;

function dayKey(value: string) {
  return new Date(value).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

function EditTimerForm({ client, timer, onSaved }: { client: PerspecTask; timer: Timer; onSaved: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, setValidationError } = useForm<{ startedAt: Date | null; endedAt: Date | null }>({
    initialValues: {
      startedAt: new Date(timer.started_at),
      endedAt: timer.ended_at ? new Date(timer.ended_at) : null,
    },
    async onSubmit(values) {
      const errors = validateTimerEdit(values.startedAt, timer.running ? null : values.endedAt);
      if (errors.startedAt || errors.endedAt) {
        if (errors.startedAt) setValidationError("startedAt", errors.startedAt);
        if (errors.endedAt) setValidationError("endedAt", errors.endedAt);
        return;
      }
      const body = {
        ...(values.startedAt ? { started_at: values.startedAt.toISOString() } : {}),
        ...(!timer.running && values.endedAt ? { ended_at: values.endedAt.toISOString() } : {}),
      };
      const ok = await runWithToast("Saving…", "Timer updated", "Could not update the timer", () =>
        unwrap(client.timers.update(timer.id, body)),
      );
      if (ok) {
        onSaved();
        pop();
      }
    },
  });
  return (
    <Form
      navigationTitle="Edit Timer"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Timer" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.DatePicker title="Started" type={Form.DatePicker.Type.DateTime} {...itemProps.startedAt} />
      {!timer.running && <Form.DatePicker title="Ended" type={Form.DatePicker.Type.DateTime} {...itemProps.endedAt} />}
    </Form>
  );
}

function SearchTimers({ client }: ClientProps) {
  const { tasksById } = useTasks(client);
  const status = useTimerStatus(client);
  const {
    data = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (account: string) => unwrap(clientFor(account).timers.list({ limit: LIMIT })),
    [accountKey(client)],
    {
      failureToastOptions: { title: "Could not load your timers" },
    },
  );

  if (error instanceof PerspecTaskApiError && error.isAuthError) {
    return <ApiKeyRequired reason={error.message} />;
  }

  const refresh = () => {
    revalidate();
    status.revalidate();
  };
  const running = status.data?.running;
  const workedToday = (status.data?.worked_today ?? 0) + (running ? secondsToday(running) : 0);

  const days = new Map<string, Timer[]>();
  for (const timer of data) {
    const key = dayKey(timer.started_at);
    days.set(key, [...(days.get(key) ?? []), timer]);
  }

  return (
    <List isLoading={isLoading || status.isLoading} searchBarPlaceholder="Search timers by task">
      {error && data.length === 0 ? (
        <ListLoadError title="Could not load your timers" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.Stopwatch} title="No timers yet" description="Start one from Search Tasks." />
      )}
      {data.length > 0 && (
        <List.Section title="Today">
          <List.Item icon={Icon.Clock} title="Tracked Today" accessories={[{ text: formatDuration(workedToday) }]} />
        </List.Section>
      )}
      {[...days.entries()].map(([day, timers]) => (
        <List.Section
          key={day}
          title={day}
          subtitle={formatDuration(timers.reduce((sum, timer) => sum + elapsedSeconds(timer), 0))}
        >
          {timers.map((timer) => {
            const task = findTask(tasksById, timer.task_id);
            const start = new Date(timer.started_at).toLocaleTimeString(undefined, { timeStyle: "short" });
            const end = timer.ended_at
              ? new Date(timer.ended_at).toLocaleTimeString(undefined, { timeStyle: "short" })
              : "now";
            return (
              <List.Item
                key={timer.id}
                icon={timer.running ? { source: Icon.Stopwatch, tintColor: Color.Green } : { source: Icon.Stopwatch }}
                title={task ? taskTitle(task) : `Task ${timer.task_id}`}
                subtitle={`${start} to ${end}`}
                accessories={[{ text: formatDuration(elapsedSeconds(timer)) }]}
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser title="Open Task in PerspecTask" url={taskUrl(timer.task_id)} />
                    <Action.Push
                      title="Edit Timer"
                      icon={Icon.Pencil}
                      target={<EditTimerForm client={client} timer={timer} onSaved={refresh} />}
                    />
                    {timer.running && (
                      <Action
                        title="Stop Timer"
                        icon={Icon.Stop}
                        onAction={async () => {
                          if (
                            await runWithToast("Stopping…", "Timer stopped", "Could not stop the timer", () =>
                              unwrap(client.timers.stop()),
                            )
                          ) {
                            refresh();
                          }
                        }}
                      />
                    )}
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={refresh}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}

export default withApiKey(SearchTimers);
