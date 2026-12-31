import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useMailList } from "./components/useMailList";
import { useState } from "react";
import { getTodo, resolveTodoCompletion, tickOffTodo } from "./bridge/modes";
import type { Todo } from "./bridge/types";
import { AccountDropdown } from "./components/AccountDropdown";
import { useAccountBadge } from "./components/accountBadge";
import { useLiveRefresh } from "./components/live";
import { withCommandSession } from "./components/session";
import { MailLoadError, SearchSection, useMailSearch } from "./components/MailRow";
import { ReadAction } from "./components/ThreadDetail";
import { SyncAction, useSyncNow } from "./components/SyncAction";
import { runPreviewed } from "./components/previewed";
import { arrival, when } from "./components/time";
import { useWebBase, web } from "./components/web";
import { keyFor } from "./components/keys";

function TodoCommand() {
  const [account, setAccount] = useState<string>();
  const { data, error, isLoading, revalidate } = useMailList(getTodo, [account]);
  const webBase = useWebBase();
  const search = useMailSearch(account);
  const sync = useSyncNow(() => {
    revalidate();
    if (search.searching) search.revalidate();
  });
  const shown = (todos: Todo[] | undefined) =>
    (todos ?? [])
      .filter((todo) => search.keep(todo.title, todo.counterparty, todo.when_label))
      .sort((a, b) => Number(Boolean(b.overdue)) - Number(Boolean(a.overdue)));

  const item = (todo: Todo) => {
    const resolution = todo.resolution;
    const completion = resolution?.status === "pending" && resolution.action === "complete" ? resolution : null;
    return (
      <List.Item
        key={todo.id}
        icon={todo.overdue ? { source: Icon.Alarm, tintColor: Color.Red } : Icon.Circle}
        title={todo.title}
        subtitle={
          [
            completion && "Completion evidence",
            todo.source_filed_at && `Left the inbox ${when(todo.source_filed_at)}`,
            todo.counterparty,
          ]
            .filter(Boolean)
            .join(" · ") || undefined
        }
        accessories={[
          ...badge(todo.account_id),
          todo.overdue && todo.when_label
            ? { tag: { value: todo.when_label, color: Color.Red }, tooltip: todo.why ?? undefined }
            : { text: todo.when_label ?? undefined, tooltip: todo.why ?? undefined },
          ...(todo.source_date ? [arrival(todo.source_date, "Received")] : []),
        ]}
        actions={
          <ActionPanel>
            {completion && (
              <Action
                title="Review Completion"
                icon={Icon.CheckCircle}
                onAction={() =>
                  runPreviewed({
                    title: "Complete this to-do?",
                    confirm: "Complete",
                    preview: () => resolveTodoCompletion(todo.id, completion.id, "accept", true),
                    commit: () => resolveTodoCompletion(todo.id, completion.id, "accept", false),
                    describe: (reply) => {
                      const quote = reply.change.changed[0]?.resolution?.quote;
                      return quote ? `${reply.change.summary}\n\n“${quote}”` : reply.change.summary;
                    },
                    noChange: (reply) => reply.change.changed.length === 0,
                    undo: () => async () => {
                      await resolveTodoCompletion(todo.id, completion.id, "undo", false);
                    },
                    done: "Completed",
                    refresh: revalidate,
                  })
                }
              />
            )}
            {completion && (
              <ReadAction
                title="Read Evidence Email"
                threadId={completion.thread_id}
                webPath={web.thread("todo", completion.thread_id)}
                onChange={revalidate}
              />
            )}
            <Action
              title="Tick Off"
              icon={Icon.CheckCircle}
              shortcut={keyFor("todo.done")}
              onAction={() =>
                runPreviewed({
                  title: "Tick this off?",
                  confirm: "Tick Off",
                  preview: () => tickOffTodo(todo.id, true),
                  commit: () => tickOffTodo(todo.id, false),
                  describe: (change) => change.change.summary,
                  failures: (change) =>
                    (change.change.unchanged ?? []).map(() => "Already done, or no longer a to-do."),
                  done: "Ticked off",
                  refresh: revalidate,
                })
              }
            />
            {webBase && (
              <Action.OpenInBrowser
                title="Open in mxr"
                url={`${webBase}${web.todo(todo.id)}`}
                shortcut={keyFor("todo.open-email")}
              />
            )}
            {todo.thread_id && (
              <ReadAction
                title="Read Source Email"
                threadId={todo.thread_id}
                webPath={web.thread("todo", todo.thread_id)}
                onChange={revalidate}
              />
            )}
            {webBase && todo.thread_id && (
              <Action.OpenInBrowser
                title="Open Source Email in mxr"
                url={`${webBase}${web.thread("todo", todo.thread_id)}`}
              />
            )}
            <ActionPanel.Section>
              <SyncAction sync={sync} />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };
  const badge = useAccountBadge(account);
  useLiveRefresh(revalidate);

  return (
    <List
      isLoading={isLoading || search.isLoading || sync.syncing}
      searchBarPlaceholder="Filter to-dos and search all mail"
      searchBarAccessory={<AccountDropdown onChange={setAccount} />}
      actions={
        <ActionPanel>
          <SyncAction sync={sync} />
        </ActionPanel>
      }
      {...search.listProps}
    >
      {error && !data && <MailLoadError error={error} retry={revalidate} />}
      {data?.empty_state && !search.searching && (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title={data.empty_state}
          actions={
            <ActionPanel>
              <SyncAction sync={sync} />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="Now" subtitle={data?.headline}>
        {shown(data?.now).map(item)}
      </List.Section>
      {data?.coming_up.map((week) => (
        <List.Section key={week.week_start} title={week.label}>
          {shown(week.todos).map(item)}
        </List.Section>
      ))}
      <List.Section title="Whenever">{shown(data?.whenever).map(item)}</List.Section>
      <List.Section title="Later">{shown(data?.later).map(item)}</List.Section>
      <SearchSection search={search} badge={badge} sync={sync} onChange={revalidate} />
    </List>
  );
}

export default withCommandSession(TodoCommand);
