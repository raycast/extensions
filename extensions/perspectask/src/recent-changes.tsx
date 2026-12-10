import type { HistoryEntry } from "@perspectask/sdk";
import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ApiKeyRequired } from "./components/api-key-required";
import { ListLoadError } from "./components/load-error";
import { useTasks } from "./components/use-tasks";
import { ClientProps, withApiKey } from "./components/with-api-key";
import { PerspecTaskApiError, accountKey, clientFor, taskUrl, unwrap } from "./lib/api";
import { findTask, taskTitle } from "./lib/tasks";
import { describeChange } from "./lib/time";

const DAYS = 7;
const LIMIT = 200;

function since(now: Date = new Date()) {
  return new Date(now.getTime() - DAYS * 24 * 60 * 60 * 1000).toISOString();
}

function RecentChanges({ client }: ClientProps) {
  const { tasksById } = useTasks(client);
  const {
    data = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (account: string) => unwrap(clientFor(account).tasks.history.list({ since: since(), limit: LIMIT })),
    [accountKey(client)],
    {
      failureToastOptions: { title: "Could not load recent changes" },
    },
  );

  if (error instanceof PerspecTaskApiError && error.isAuthError) {
    return <ApiKeyRequired reason={error.message} />;
  }

  const days = new Map<string, HistoryEntry[]>();
  for (const entry of data) {
    const key = new Date(entry.at).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
    days.set(key, [...(days.get(key) ?? []), entry]);
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search changes by task">
      {error && data.length === 0 ? (
        <ListLoadError title="Could not load recent changes" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.Clock} title={`No changes in the last ${DAYS} days`} />
      )}
      {[...days.entries()].map(([day, entries]) => (
        <List.Section key={day} title={day}>
          {entries.map((entry, index) => {
            const task = findTask(tasksById, entry.task_id);
            return (
              <List.Item
                key={`${entry.task_id}-${entry.at}-${index}`}
                icon={Icon.Clock}
                title={task ? taskTitle(task) : `Task ${entry.task_id}`}
                subtitle={entry.encrypted ? "Encrypted change" : describeChange(entry)}
                accessories={[
                  {
                    text: new Date(entry.at).toLocaleTimeString(undefined, { timeStyle: "short" }),
                    tooltip: new Date(entry.at).toLocaleString(),
                  },
                ]}
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser title="Open Task in PerspecTask" url={taskUrl(entry.task_id)} />
                    <Action.CopyToClipboard
                      title="Copy Task ID"
                      content={entry.task_id}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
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

export default withApiKey(RecentChanges);
