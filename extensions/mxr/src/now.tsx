import { Action, ActionPanel, Color, Icon, type LaunchProps, List } from "@raycast/api";
import { useMailList } from "./components/useMailList";
import { useState } from "react";
import { getNow, markDone, tickOffTodo } from "./bridge/modes";
import type { NowData } from "./bridge/types";
import { AccountDropdown } from "./components/AccountDropdown";
import { senderFace } from "./components/faces";
import { useAccountBadge } from "./components/accountBadge";
import { useLiveRefresh } from "./components/live";
import { withCommandSession } from "./components/session";
import { MailLoadError, SearchSection, useMailSearch } from "./components/MailRow";
import { ReplyForm } from "./components/ReplyForm";
import { SyncAction, useSyncNow } from "./components/SyncAction";
import { ReadAction } from "./components/ThreadDetail";
import { itemErrors, runPreviewed } from "./components/previewed";
import { arrival } from "./components/time";
import { useWebBase, web } from "./components/web";
import Updates from "./updates";
import { keyFor } from "./components/keys";

function Now({ launchContext }: LaunchProps<{ launchContext: { itemId: string } }>) {
  const [account, setAccount] = useState<string>();
  const { data, error, isLoading, revalidate } = useMailList(getNow, [account]);
  const badge = useAccountBadge(account);
  useLiveRefresh(revalidate);
  const search = useMailSearch(account);
  const sync = useSyncNow(() => {
    revalidate();
    if (search.searching) search.revalidate();
  });
  const { keep } = search;
  const webBase = useWebBase();
  const open = (path: string) =>
    webBase && (
      <Action.OpenInBrowser title="Open in mxr" url={`${webBase}${path}`} shortcut={keyFor("now.open-email")} />
    );
  const now: NowData | undefined = data;

  return (
    <List
      isLoading={isLoading || search.isLoading || sync.syncing}
      selectedItemId={now ? launchContext?.itemId : undefined}
      searchBarPlaceholder="Filter Now and search all mail"
      searchBarAccessory={<AccountDropdown onChange={setAccount} />}
      actions={
        <ActionPanel>
          <SyncAction sync={sync} />
        </ActionPanel>
      }
      {...search.listProps}
    >
      {error && !data && <MailLoadError error={error} retry={revalidate} />}
      {now && now.item_count === 0 && !search.searching && (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title={now.empty_state ?? "Nothing needs you"}
          description={now.not_now ?? undefined}
          actions={
            <ActionPanel>
              <SyncAction sync={sync} />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="People" subtitle={now?.headline}>
        {now?.people.rows
          .filter(({ row }) => keep(row.counterparty_name, row.counterparty_email, row.subject))
          .map(({ row, why }) => (
            <List.Item
              key={`person-${row.thread_id}`}
              id={row.thread_id}
              icon={senderFace(row.counterparty_name, row.counterparty_email)}
              title={row.counterparty_name ?? row.counterparty_email}
              subtitle={row.subject}
              accessories={[
                ...(row.overdue ? [{ tag: { value: "Overdue", color: Color.Orange }, tooltip: why }] : []),
                ...badge(row.account_id),
                { text: why },
                arrival(row.since),
              ]}
              actions={
                <ActionPanel>
                  <ReadAction
                    threadId={row.thread_id}
                    webPath={web.thread("messages", row.thread_id)}
                    replyTo={{
                      messageId: row.message_id,
                      to: row.counterparty_name ?? row.counterparty_email,
                    }}
                    onChange={revalidate}
                  />
                  <Action.Push
                    title="Reply"
                    icon={Icon.Reply}
                    shortcut={keyFor("now.reply")}
                    target={
                      <ReplyForm
                        threadId={row.thread_id}
                        messageId={row.message_id}
                        to={row.counterparty_name ?? row.counterparty_email}
                        onSent={revalidate}
                      />
                    }
                  />
                  {open(web.thread("messages", row.thread_id))}
                  <Action
                    title="Done Here"
                    icon={Icon.Checkmark}
                    shortcut={keyFor("now.done")}
                    onAction={() =>
                      runPreviewed({
                        title: "Done here?",
                        confirm: "Done Here",
                        preview: () => markDone("messages", [row.thread_id], true),
                        commit: () => markDone("messages", [row.thread_id], false),
                        describe: (done) => done.items.map((item) => item.copy).join("\n"),
                        failures: (done) => itemErrors(done.items),
                        undoId: (done) => done.mutation_id,
                        done: "Done here",
                        refresh: revalidate,
                      })
                    }
                  />
                  <ActionPanel.Section>
                    <SyncAction sync={sync} />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          ))}
      </List.Section>
      <List.Section title="Due Soon" subtitle={now?.due_soon.more_line ?? undefined}>
        {(now?.due_soon.todos ?? [])
          .filter(({ todo }) => keep(todo.title, todo.person_label, todo.counterparty, todo.when_label))
          .sort((a, b) => Number(Boolean(b.todo.overdue)) - Number(Boolean(a.todo.overdue)))
          .map(({ todo, why }) => (
            <List.Item
              key={`todo-${todo.id}`}
              id={todo.id}
              icon={todo.overdue ? { source: Icon.Alarm, tintColor: Color.Red } : Icon.Circle}
              title={todo.title}
              subtitle={todo.person_label ?? todo.counterparty ?? undefined}
              accessories={[
                ...badge(todo.account_id),
                todo.overdue ? { tag: { value: why, color: Color.Red } } : { text: why },
              ]}
              actions={
                <ActionPanel>
                  {open(web.todo(todo.id))}
                  <Action
                    title="Tick Off"
                    icon={Icon.CheckCircle}
                    shortcut={keyFor("now.done")}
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
                  <ActionPanel.Section>
                    <SyncAction sync={sync} />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          ))}
      </List.Section>
      {now?.updates && keep(now.updates.headline, now.updates.title, now.updates.line) && (
        <List.Section title="Notices">
          <List.Item
            icon={Icon.Bell}
            title={now.updates.headline ?? now.updates.title ?? "Notices"}
            subtitle={now.updates.line}
            accessories={now.updates.cut_label ? [{ text: now.updates.cut_label }] : []}
            actions={
              <ActionPanel>
                <Action.Push title="Show Notices" icon={Icon.List} target={<Updates />} />
                {open(web.mode("updates"))}
                <ActionPanel.Section>
                  <SyncAction sync={sync} />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {now?.reading && keep(now.reading.subject, now.reading.sender_name, now.reading.sender_email) && (
        <List.Section title="Newsletters">
          <List.Item
            icon={senderFace(now.reading.sender_name, now.reading.sender_email)}
            title={now.reading.subject}
            subtitle={now.reading.sender_name ?? now.reading.sender_email}
            accessories={[...badge(now.reading.account_id), { text: now.reading.why }]}
            actions={
              <ActionPanel>
                <ReadAction
                  threadId={now.reading.thread_id}
                  webPath={web.thread("reading", now.reading.thread_id)}
                  onChange={revalidate}
                />
                {open(web.thread("reading", now.reading.thread_id))}
                <ActionPanel.Section>
                  <SyncAction sync={sync} />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {now?.coming_up && now.coming_up.length > 0 && (
        <List.Section title="Coming Up">
          {now.coming_up
            .filter((moment) => keep(moment.label))
            .map((moment) => (
              <List.Item
                key={`moment-${moment.record_id}-${moment.at}`}
                icon={Icon.Calendar}
                title={moment.label}
                accessories={[arrival(moment.at)]}
                actions={
                  <ActionPanel>
                    {open(web.mode("archive"))}
                    <ActionPanel.Section>
                      <SyncAction sync={sync} />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      )}
      <SearchSection search={search} badge={badge} sync={sync} onChange={revalidate} />
    </List>
  );
}

export default withCommandSession(Now);
