import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { useState } from "react";
import type { Inbox, InboxMessage, InboxMessageFolder, InboxSelector, InboxThread, MoveThreadFolder } from "resend";
import { getResend, withResend } from "./lib/oauth";
import type { ThreadLaunchContext } from "./lib/widgets";
import ErrorComponent from "./components/ErrorComponent";

export default withResend(Command);

function Command({ launchContext }: LaunchProps<{ launchContext?: ThreadLaunchContext }>) {
  if (launchContext?.thread) {
    return (
      <ThreadDetail
        selector={{ inboxId: launchContext.inboxId }}
        thread={launchContext.thread}
        onChange={() => {}}
        isRoot
      />
    );
  }
  return <Inboxes />;
}

const THREAD_EMAIL_LIMIT = 100;

const archiveShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "e" },
  Windows: { modifiers: ["ctrl"], key: "e" },
};

const FOLDERS: { value: InboxMessageFolder; title: string; icon: Icon }[] = [
  { value: "inbox", title: "Inbox", icon: Icon.Tray },
  { value: "sent", title: "Sent", icon: Icon.Airplane },
  { value: "archive", title: "Archive", icon: Icon.Box },
  { value: "spam", title: "Spam", icon: Icon.ExclamationMark },
  { value: "trash", title: "Trash", icon: Icon.Trash },
];

function Inboxes() {
  const {
    data: inboxes,
    isLoading,
    error,
    pagination,
    revalidate,
  } = useCachedPromise(
    () => async (options) => {
      const response = await getResend().inboxes.list({ after: options.lastItem?.id });
      if (response.error) throw new Error(response.error.message);
      return { data: response.data.data, hasMore: response.data.has_more };
    },
    [],
    {
      initialData: [],
      failureToastOptions: { title: "Could Not Load Inboxes" },
    },
  );

  if (error) return <ErrorComponent error={error} />;

  return (
    <List isLoading={isLoading} pagination={pagination} searchBarPlaceholder="Search inboxes">
      {!isLoading && inboxes.length === 0 ? (
        <List.EmptyView
          icon={Icon.Tray}
          title="No Inboxes"
          description="Create an inbox in the Resend dashboard to read and reply to email here."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Inboxes in Resend" url="https://resend.com/inboxes" />
              <Action title="Reload Inboxes" icon={Icon.Redo} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        inboxes.map((inbox) => (
          <List.Item
            key={inbox.id}
            icon={Icon.Tray}
            title={inbox.name || inbox.email_address}
            subtitle={inbox.name ? inbox.email_address : undefined}
            keywords={[inbox.email_address]}
            accessories={[
              ...(inbox.unread > 0 ? [{ tag: { value: `${inbox.unread} unread`, color: Color.Blue } }] : []),
              ...(inbox.last_received ? [{ date: new Date(inbox.last_received), tooltip: "Last received" }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Open Inbox"
                  icon={Icon.Tray}
                  target={<InboxThreads inbox={inbox} onChange={revalidate} />}
                />
                <Action.CopyToClipboard title="Copy Email Address" content={inbox.email_address} />
                <Action.CopyToClipboard title="Copy Inbox ID" content={inbox.id} />
                <Action title="Reload Inboxes" icon={Icon.Redo} onAction={revalidate} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

function InboxThreads({ inbox, onChange }: { inbox: Inbox; onChange: () => void }) {
  const [folder, setFolder] = useState<InboxMessageFolder>("inbox");
  const [query, setQuery] = useState("");
  const selector: InboxSelector = { inboxId: inbox.id };

  const {
    data: threads,
    isLoading,
    error,
    pagination,
    revalidate,
  } = useCachedPromise(
    (inboxId: string, folder: InboxMessageFolder, query: string) => async (options) => {
      const filters = { inboxId, folders: [folder], after: options.lastItem?.id };
      const threads = getResend().inboxes.threads;
      const response = query ? await threads.search({ ...filters, query }) : await threads.list(filters);
      if (response.error) throw new Error(response.error.message);
      return { data: response.data.data, hasMore: response.data.has_more };
    },
    [inbox.id, folder, query.trim()],
    {
      initialData: [],
      keepPreviousData: true,
      failureToastOptions: { title: "Could Not Load Threads" },
    },
  );

  if (error) return <ErrorComponent error={error} />;

  function refresh() {
    revalidate();
    onChange();
  }

  async function updateThread(thread: InboxThread, change: { read: boolean } | { folder: MoveThreadFolder }) {
    const toast = await showToast(Toast.Style.Animated, "Updating thread");
    try {
      const response = await getResend().inboxes.threads.update({ ...selector, threadId: thread.id, ...change });
      if (response.error) throw new Error(response.error.message);
      toast.style = Toast.Style.Success;
      toast.title = "read" in change ? `Marked as ${change.read ? "Read" : "Unread"}` : `Moved to ${change.folder}`;
      refresh();
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Update Thread" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      navigationTitle={inbox.name || inbox.email_address}
      searchBarPlaceholder={`Search ${inbox.email_address}`}
      onSearchTextChange={setQuery}
      throttle
      searchBarAccessory={
        <List.Dropdown tooltip="Folder" value={folder} onChange={(value) => setFolder(value as InboxMessageFolder)}>
          {FOLDERS.map((item) => (
            <List.Dropdown.Item key={item.value} title={item.title} value={item.value} icon={item.icon} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView icon={Icon.Tray} title={query ? "No Matching Threads" : "No Threads in This Folder"} />
      {threads.map((thread) => (
        <List.Item
          key={thread.id}
          icon={thread.read ? Icon.Envelope : { source: Icon.Dot, tintColor: Color.Blue }}
          title={thread.subject || "(No Subject)"}
          subtitle={thread.from || undefined}
          accessories={[
            ...thread.labels.map((label) => ({ tag: { value: label.name, color: label.color } })),
            ...(thread.has_attachment ? [{ icon: Icon.Paperclip }] : []),
            ...(thread.email_count > 1 ? [{ text: `${thread.email_count}`, icon: Icon.SpeechBubble }] : []),
            { date: new Date(thread.received_at) },
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Read Thread"
                icon={Icon.Eye}
                target={<ThreadDetail selector={selector} thread={thread} onChange={refresh} />}
              />
              <Action.CopyToClipboard title="Copy Thread ID" content={thread.id} />
              <Action
                title={thread.read ? "Mark as Unread" : "Mark as Read"}
                icon={thread.read ? Icon.Dot : Icon.CheckCircle}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "u" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "u" },
                }}
                onAction={() => updateThread(thread, { read: !thread.read })}
              />
              {thread.folder === "inbox" ? (
                <Action
                  title="Archive Thread"
                  icon={Icon.Box}
                  shortcut={archiveShortcut}
                  onAction={() => updateThread(thread, { folder: "archive" })}
                />
              ) : (
                <Action
                  title="Move to Inbox"
                  icon={Icon.Tray}
                  shortcut={archiveShortcut}
                  onAction={() => updateThread(thread, { folder: "inbox" })}
                />
              )}
              {thread.folder !== "trash" && (
                <Action
                  title="Move to Trash"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => updateThread(thread, { folder: "trash" })}
                />
              )}
              <ActionPanel.Section>
                <Action title="Reload Threads" icon={Icon.Redo} onAction={revalidate} />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function ThreadDetail({
  selector,
  thread,
  onChange,
  isRoot = false,
}: {
  selector: InboxSelector;
  thread: InboxThread;
  onChange: () => void;
  isRoot?: boolean;
}) {
  const {
    data: { emails, hasMore },
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (threadId: string) => {
      const threads = getResend().inboxes.threads;
      const response = await threads.emails.list({ ...selector, threadId, limit: THREAD_EMAIL_LIMIT });
      if (response.error) throw new Error(response.error.message);
      if (!thread.read) {
        const marked = await threads.update({ ...selector, threadId, read: true });
        if (marked.error) await showFailureToast(marked.error.message, { title: "Could Not Mark Thread as Read" });
        else onChange();
      }
      return { emails: response.data.data, hasMore: response.data.has_more };
    },
    [thread.id],
    {
      initialData: { emails: [], hasMore: false },
      failureToastOptions: { title: "Could Not Load Thread" },
    },
  );

  if (error) return <ErrorComponent error={error} />;

  const latestInbound = emails.findLast((email) => email.direction === "inbound") ?? emails.at(-1);
  const replyTarget = (replyAll: boolean) =>
    latestInbound && (
      <ReplyForm
        selector={selector}
        threadId={thread.id}
        email={latestInbound}
        replyAll={replyAll}
        onSent={() => {
          revalidate();
          onChange();
        }}
      />
    );

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={isRoot ? undefined : thread.subject || "Thread"}
      markdown={[
        `# ${thread.subject || "(No Subject)"}`,
        ...emails.map(formatEmail),
        ...(hasMore
          ? [`_Showing the first ${THREAD_EMAIL_LIMIT} emails. Open the thread in Resend to read the rest._`]
          : []),
      ].join("\n\n---\n\n")}
      actions={
        latestInbound && (
          <ActionPanel>
            <Action.Push title="Reply" icon={Icon.Reply} target={replyTarget(false)} />
            <Action.Push
              title="Reply All"
              icon={Icon.Reply}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "r" },
                Windows: { modifiers: ["ctrl", "shift"], key: "r" },
              }}
              target={replyTarget(true)}
            />
            <Action.CopyToClipboard title="Copy Thread ID" content={thread.id} />
          </ActionPanel>
        )
      }
    />
  );
}

function ReplyForm({
  selector,
  threadId,
  email,
  replyAll,
  onSent,
}: {
  selector: InboxSelector;
  threadId: string;
  email: InboxMessage;
  replyAll: boolean;
  onSent: () => void;
}) {
  const { pop } = useNavigation();
  const [isSending, setIsSending] = useState(false);
  const { handleSubmit, itemProps } = useForm<{ text: string }>({
    async onSubmit({ text }) {
      if (isSending) return;
      setIsSending(true);
      const toast = await showToast(Toast.Style.Animated, "Sending reply");
      try {
        const response = await getResend().inboxes.threads.emails.reply({
          ...selector,
          threadId,
          emailId: email.id,
          text,
          ...(replyAll ? { replyAll: true } : {}),
        });
        if (response.error) throw new Error(response.error.message);
        toast.style = Toast.Style.Success;
        toast.title = "Sent Reply";
        onSent();
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Could Not Send Reply" });
      } finally {
        setIsSending(false);
      }
    },
    validation: {
      text: (value) => (value?.trim() ? undefined : "The reply cannot be empty"),
    },
  });

  return (
    <Form
      isLoading={isSending}
      navigationTitle={replyAll ? "Reply All" : "Reply"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Reply" icon={Icon.Airplane} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="To" text={replyAll ? `${email.from} and everyone on the thread` : email.from} />
      <Form.Description title="Subject" text={email.subject || "(No Subject)"} />
      <Form.TextArea title="Message" placeholder="Write your reply…" enableMarkdown={false} {...itemProps.text} />
    </Form>
  );
}

function formatEmail(email: InboxMessage) {
  const header = [
    `**${email.direction === "outbound" ? "You" : email.from}** · ${new Date(email.received_at).toLocaleString()}`,
    `To: ${email.to.join(", ")}`,
    ...(email.cc.length ? [`CC: ${email.cc.join(", ")}`] : []),
    ...(email.attachments.length
      ? [`Attachments: ${email.attachments.map((file) => file.filename || "Unnamed").join(", ")}`]
      : []),
  ].join("  \n");
  return `${header}\n\n${email.text || email.html || "_This email has no body._"}`;
}
