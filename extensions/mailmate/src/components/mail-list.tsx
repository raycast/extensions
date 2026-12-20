import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { openExtensionPreferences } from "@raycast/api";
import { showFailureToast, useCachedState, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  countMessages,
  isInbox,
  listMailboxes,
  mailIndex,
  Message,
  MessagesFolderNotFoundError,
} from "../lib/index-db";
import { refreshIndex, Scope, searchMessages, SORT_ORDERS, SortOrder } from "../lib/index-db";
import { accountsAndMailboxes, dateOf, readMessageContent, scopeFromValue, scopeToValue } from "../lib/mail";
import { senderOf, sortTime, subjectOf } from "../lib/mail";
import { bareMessageId, composeInMailMate, messageUrl, openInMailMate, replySubject } from "../lib/mailmate";

type Status = { kind: "loading" | "ready" } | { kind: "no-folder" | "error"; message: string };

/** What a list without messages shows: the index state, else `none`. */
function emptyState(status: Status, none: { title: string; description?: string }) {
  if (status.kind !== "no-folder" && status.kind !== "error") {
    return { icon: Icon.MagnifyingGlass, ...(status.kind === "ready" ? none : { title: "Reading your mail…" }) };
  }
  const missing = status.kind === "no-folder";
  return {
    icon: missing ? Icon.ExclamationMark : { source: Icon.Warning, tintColor: Color.Red },
    title: missing ? "MailMate's messages folder was not found" : "Could not read your mail",
    description: status.message,
  };
}

/**
 * The index state: the saved index at once, then an update. `progress` shows a toast on the first update and on a
 * full check. Failures are state, so that widgets and the menu bar show them without toasts.
 */
function useIndex(progress: boolean) {
  const [status, setStatus] = useState<Status>({ kind: "loading" });
  const [version, setVersion] = useState(0);
  const [isUpdating, setIsUpdating] = useState(true);
  const update = useCallback(async (full = false) => {
    const show = () => {
      setStatus({ kind: "ready" });
      setVersion((v) => v + 1);
    };
    setIsUpdating(true);
    let toast: Toast | undefined;
    let ready = false;
    try {
      ready = countMessages(mailIndex().db, "") > 0;
      if (ready) setStatus({ kind: "ready" });
      if (progress && (!ready || full)) {
        const title = ready ? "Checking every message" : "Reading your mail";
        toast = await showToast({ style: Toast.Style.Animated, title });
      }
      let shown = 0;
      await refreshIndex({
        full,
        onProgress: (done, total) => {
          if (toast) toast.message = `${done.toLocaleString()} of ${total.toLocaleString()} messages`;
          if (done - shown < 2000) return;
          shown = done;
          show();
        },
      });
      show();
      await toast?.hide();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (toast) Object.assign(toast, { style: Toast.Style.Failure, title: "Could not read your mail", message });
      if (error instanceof MessagesFolderNotFoundError) setStatus({ kind: "no-folder", message });
      else if (!ready) setStatus({ kind: "error", message });
    } finally {
      setIsUpdating(false);
    }
  }, []);
  useEffect(() => void update(), [update]);
  return { status, version, isUpdating, update };
}

/** The newest inbox messages, for the widget and the menu bar. */
export function useRecentMail(account: string | undefined, limit: number) {
  const { status, version, isUpdating, update } = useIndex(false);
  const wanted = account?.trim() || undefined;
  const messages = useMemo(
    () =>
      status.kind === "ready" ? searchMessages(mailIndex().db, "", { account: wanted, inboxes: true }, limit) : [],
    [status.kind, version, wanted, limit],
  );
  const none = `${wanted ? `The inbox of ${wanted} has` : "Your inboxes have"} no messages.`;
  const { title, description } = emptyState(status, { title: "No messages", description: none });
  const empty = { title, description };
  return { messages, empty, noFolder: status.kind === "no-folder", isLoading: isUpdating, reload: () => update() };
}

const run = (title: string, task: () => Promise<unknown>) => () =>
  task().catch((error) => showFailureToast(error, { title }));

export function OpenAction({ message: { messageId: id } }: { message: Message }) {
  if (!id) return null;
  const open = run("Could not open the message", () => openInMailMate(id));
  return <Action title="Open in MailMate" icon={Icon.Envelope} onAction={open} />;
}

function MessageActions({ message }: { message: Message }) {
  const { messageId: id, fromAddress: from } = message;
  const reply = run("Could not open a reply", async () => {
    await composeInMailMate({ to: [from], subject: replySubject(message.subject), inReplyTo: id });
    await showToast({ title: "Reply opened in MailMate" });
  });
  const copies: [string, string | undefined, Keyboard.Shortcut?][] = [
    ["Copy Message Link", id && messageUrl(id), Keyboard.Shortcut.Common.CopyDeeplink],
    ["Copy Message-ID", id && bareMessageId(id), Keyboard.Shortcut.Common.Copy],
    ["Copy Sender Address", from],
  ];
  return (
    <>
      <ActionPanel.Section>
        <OpenAction message={message} />
        {from ? (
          <Action
            title="Reply in MailMate"
            icon={Icon.Reply}
            shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
            onAction={reply}
          />
        ) : null}
        <Action.ShowInFinder path={message.path} shortcut={Keyboard.Shortcut.Common.Open} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {copies.map(([title, content, shortcut]) =>
          content ? <Action.CopyToClipboard key={title} title={title} content={content} shortcut={shortcut} /> : null,
        )}
      </ActionPanel.Section>
    </>
  );
}

function MessageDetail({ message }: { message: Message }) {
  const { data, isLoading, error } = usePromise(readMessageContent, [message.path]);
  const { Label, TagList, Separator } = List.Item.Detail.Metadata;
  const heading = `## ${subjectOf(message).replace(/([\\`*_#[\]<>])/g, "\\$1")}\n\n`;
  const from = [message.fromName, message.fromAddress && `<${message.fromAddress}>`].filter(Boolean).join(" ");
  const date = new Date(sortTime(message)).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });
  return (
    <List.Item.Detail
      isLoading={isLoading}
      markdown={error ? `Could not read the message: ${error.message}` : heading + (data?.markdown ?? "")}
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="From" text={from} />
          {message.to ? <Label title="To" text={message.to} /> : null}
          {data?.cc ? <Label title="Cc" text={data.cc} /> : null}
          <Label title="Date" text={date} />
          {/* Attachments come before the account, so that the action bar does not cover them. */}
          {data?.attachments.length ? (
            <TagList title="Attachments">
              {data.attachments.map((name, i) => (
                <TagList.Item key={`${name}-${i}`} text={name} />
              ))}
            </TagList>
          ) : null}
          <Separator />
          <Label title="Account" text={message.account} />
          <Label title="Mailbox" text={message.mailbox} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

const KEYWORDS = `# Search Keywords

Words and \`"quoted phrases"\` match the subject, sender, recipients, Cc and mailbox. Case and accents do not matter.

| Keyword | Finds |
| --- | --- |
| \`from:ana\` | sender name or address |
| \`to:\` \`cc:\` \`subject:\` | that field only; \`from:"Ana Pérez"\` for spaces |
| \`has:attachment\` | messages with an attached file; inline images do not count |
| \`in:inbox\` \`in:arch\` | mailboxes with a name part that starts with the text |
| \`account:gmail\` | accounts whose address contains the text |
| \`after:2026-11-01\` \`before:2026-12\` | from the start of a day, month or year; before its start |
| \`newer_than:7d\` \`older_than:2m\` | age in days (d), weeks (w), months (m) or years (y) |
| \`-word\` \`-from:shop\` | a minus excludes |

All parts must match. An unknown keyword is searched as text.`;

const keywordsAction = (
  <Action.Push
    title="Search Keywords"
    icon={Icon.QuestionMarkCircle}
    shortcut={{ modifiers: ["cmd"], key: "/" }}
    target={<Detail navigationTitle="Search Keywords" markdown={KEYWORDS} />}
  />
);

const ALL = scopeToValue({});
const ALL_INBOXES = scopeToValue({ inboxes: true });
const SORTS: Record<SortOrder, [string, Icon]> = {
  newest: ["Newest First", Icon.ArrowDown],
  oldest: ["Oldest First", Icon.ArrowUp],
  sender: ["Sender (A–Z)", Icon.Person],
  subject: ["Subject (A–Z)", Icon.Text],
};

/**
 * `search` searches all mail, with a dropdown of accounts and mailboxes. `inbox` shows the inbox chosen in the
 * dropdown, or all inboxes; the choice is kept. Both keep their sort order.
 */
export function MailList({ mode }: { mode: "search" | "inbox" }) {
  const inbox = mode === "inbox";
  const { status, version, isUpdating, update } = useIndex(true);
  const [text, setText] = useState("");
  const [searchScope, setSearchScope] = useState(ALL);
  const [inboxScope, setInboxScope] = useCachedState("inbox-scope", ALL_INBOXES);
  const [savedSort, setSort] = useCachedState<SortOrder>(`sort-${mode}`, "newest");
  const [showingDetail, setShowingDetail] = useState(true);
  const [total, setTotal] = useState<number>();
  const sort = SORT_ORDERS.includes(savedSort) ? savedSort : "newest";
  const value = inbox ? inboxScope : searchScope;
  const scope = useMemo(() => scopeFromValue(value), [value]);
  const db = status.kind === "ready" ? mailIndex().db : undefined;
  const scopes = useMemo(() => (db ? accountsAndMailboxes(listMailboxes(db)) : undefined), [db, version]);
  const results = useMemo(
    () => (db ? searchMessages(db, text, scope, 200, sort) : []),
    [db, text, scope, sort, version],
  );
  // The total can take longer than the results, so it comes after them.
  useEffect(() => {
    setTotal(undefined);
    const timer = db && setTimeout(() => setTotal(countMessages(db, text, scope)), 0);
    return () => clearTimeout(timer || undefined);
  }, [db, text, scope, version]);
  const accounts = scopes?.filter((s) => s.mailboxes.some(isInbox)).map((s) => s.account);
  useEffect(() => {
    const gone = scope.account && accounts && !accounts.some((a) => a.toLowerCase() === scope.account?.toLowerCase());
    if (inbox && gone && !isUpdating) setInboxScope(ALL_INBOXES);
  }, [inbox, accounts?.join(), scope.account, isUpdating]);

  const reload = (
    <Action
      title="Update Mail"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => update(true)}
    />
  );
  const shown = total !== undefined && total > results.length ? `${results.length} of ${total.toLocaleString()}` : "";
  const sectionTitle =
    sort === "newest" ? (shown ? `Newest ${shown}` : undefined) : [SORTS[sort][0], shown].filter(Boolean).join(" · ");
  // Until the accounts load, the saved inbox is an item of its own, so that the dropdown keeps it.
  const sections: [string, [string, Scope, Icon][]][] = inbox
    ? [
        [
          "Accounts",
          (accounts ?? (scope.account ? [scope.account] : [])).map((a) => [
            a,
            { account: a, inboxes: true },
            Icon.Person,
          ]),
        ],
      ]
    : (scopes ?? []).map(({ account, mailboxes }) => [
        account,
        [
          [`All of ${account}`, { account }, Icon.Person],
          ...mailboxes.map((m): [string, Scope, Icon] => [m, { account, mailbox: m }, Icon.Folder]),
        ],
      ]);
  const empty = emptyState(status, { title: inbox && !text ? "This inbox has no messages" : "No messages found" });
  const tagOf = (m: Message) =>
    showingDetail
      ? undefined
      : inbox
        ? scope.account
          ? undefined
          : m.account
        : scope.mailbox === undefined
          ? m.mailbox
          : undefined;

  return (
    <List
      isLoading={status.kind === "loading" || isUpdating}
      filtering={false}
      onSearchTextChange={setText}
      navigationTitle={inbox ? "Inbox" : undefined}
      searchBarPlaceholder={
        inbox
          ? `Filter ${scope.account ? `the inbox of ${scope.account}` : "all inboxes"}, or use from: has:attachment…`
          : "Search, or use from: to: subject: has:attachment in: after:…"
      }
      isShowingDetail={showingDetail && results.length > 0}
      searchBarAccessory={
        <List.Dropdown
          tooltip={inbox ? "Inbox" : "Account and Mailbox"}
          value={value}
          onChange={(next) => (inbox ? accounts && setInboxScope(next) : setSearchScope(next))}
        >
          <List.Dropdown.Item
            title={inbox ? "All Inboxes" : "All Mail"}
            value={inbox ? ALL_INBOXES : ALL}
            icon={Icon.Tray}
          />
          {sections.map(([title, items]) => (
            <List.Dropdown.Section key={title} title={title}>
              {items.map(([name, s, icon]) => (
                <List.Dropdown.Item key={scopeToValue(s)} title={name} value={scopeToValue(s)} icon={icon} />
              ))}
            </List.Dropdown.Section>
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        {...empty}
        actions={
          <ActionPanel>
            {status.kind === "no-folder" ? (
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            ) : (
              reload
            )}
            {keywordsAction}
          </ActionPanel>
        }
      />
      <List.Section title={sectionTitle}>
        {results.map((message) => (
          <List.Item
            key={message.path}
            id={message.path}
            title={subjectOf(message)}
            subtitle={showingDetail ? undefined : senderOf(message)}
            accessories={[
              ...(message.attachment ? [{ icon: Icon.Paperclip, tooltip: "Has attachments" }] : []),
              ...(tagOf(message) ? [{ tag: tagOf(message) }] : []),
              { text: dateOf(message) },
            ]}
            detail={showingDetail ? <MessageDetail message={message} /> : undefined}
            actions={
              <ActionPanel>
                <MessageActions message={message} />
                <ActionPanel.Section>
                  <Action
                    title={showingDetail ? "Hide Details" : "Show Details"}
                    icon={Icon.Sidebar}
                    shortcut={{ modifiers: ["cmd"], key: "d" }}
                    onAction={() => setShowingDetail((v) => !v)}
                  />
                  <ActionPanel.Submenu
                    title="Sort by"
                    icon={Icon.ArrowUp}
                    shortcut={Keyboard.Shortcut.Common.Duplicate}
                  >
                    {SORT_ORDERS.map((order) => (
                      <Action
                        key={order}
                        title={SORTS[order][0]}
                        icon={order === sort ? Icon.Checkmark : SORTS[order][1]}
                        onAction={() => setSort(order)}
                      />
                    ))}
                  </ActionPanel.Submenu>
                  {reload}
                  {keywordsAction}
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
