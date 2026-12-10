import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  openCommandPreferences,
  showToast,
  Toast,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getWidgetResend, signInToResend } from "../lib/oauth";
import { loadUnreadEmails, shortAge, threadLaunchContext, type UnreadThread } from "../lib/widgets";

const openInboxes = () => launchCommand({ name: "inboxes", type: LaunchType.UserInitiated });
const openThread = (thread: UnreadThread) =>
  launchCommand({ name: "inboxes", type: LaunchType.UserInitiated, context: threadLaunchContext(thread) });

export default function UnreadEmails() {
  const { inboxes = "" } = getPreferenceValues<Preferences.Widgets.UnreadEmails>();
  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (filter: string) => loadUnreadEmails(await getWidgetResend(), filter),
    [inboxes],
    { onError: () => {} },
  );

  const reload = <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />;

  if (error) {
    return (
      <Widget.List isLoading={isLoading} actions={<ActionPanel>{reload}</ActionPanel>}>
        <Widget.EmptyState title="Could Not Load Unread Email" subtitle={error.message} />
      </Widget.List>
    );
  }

  if (data?.status === "signed-out") {
    return (
      <Widget.List
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action
              title="Sign In to Resend"
              icon={Icon.Person}
              onAction={async () => {
                await signInToResend();
                revalidate();
              }}
            />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Sign In to Resend" subtitle="Connect your account to see unread email." />
      </Widget.List>
    );
  }

  if (data?.status === "missing-inboxes") {
    return (
      <Widget.List
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action title="Configure Inboxes" icon={Icon.Gear} onAction={openCommandPreferences} />
            {reload}
          </ActionPanel>
        }
      >
        <Widget.EmptyState
          title="Inbox Not Found"
          subtitle={`No inbox matches ${data.missing.join(", ")}. Check the Inboxes preference.`}
        />
      </Widget.List>
    );
  }

  const threads = data?.status === "ok" ? data.threads : [];
  const showInbox = data?.status === "ok" && data.inboxCount > 1;

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <Action title="Open Inboxes" icon={Icon.Tray} onAction={openInboxes} />
          {reload}
        </ActionPanel>
      }
    >
      {threads.map((thread) => (
        <ThreadItem key={thread.id} thread={thread} showInbox={showInbox} onChange={revalidate} />
      ))}
      <Widget.EmptyState title="No Unread Email" subtitle="You're all caught up." />
    </Widget.List>
  );
}

function ThreadItem({
  thread,
  showInbox,
  onChange,
}: {
  thread: UnreadThread;
  showInbox: boolean;
  onChange: () => void;
}) {
  const inboxName = thread.inbox.name || thread.inbox.email_address;
  return (
    <Widget.List.Item
      id={thread.id}
      icon={Icon.Envelope}
      title={thread.subject || "(No subject)"}
      subtitle={thread.from ?? undefined}
      accessories={[
        ...(showInbox ? [{ text: inboxName, icon: Icon.Tray }] : []),
        { text: shortAge(thread.received_at), tooltip: new Date(thread.received_at).toLocaleString() },
      ]}
      actions={
        <ActionPanel>
          <Action title="Open Thread" icon={Icon.Eye} onAction={() => openThread(thread)} />
          <Action
            title="Mark as Read"
            icon={Icon.CheckCircle}
            onAction={async () => {
              const resend = await getWidgetResend();
              if (!resend) throw new Error("Sign in to Resend to mark email as read");
              const response = await resend.inboxes.threads.update({
                inboxId: thread.inbox.id,
                threadId: thread.id,
                read: true,
              });
              if (response.error) throw new Error(response.error.message);
              await showToast({ style: Toast.Style.Success, title: "Marked as Read" });
              onChange();
            }}
          />
          <Action title="Open Inboxes" icon={Icon.Tray} onAction={openInboxes} />
          <Action.CopyToClipboard title="Copy Thread ID" content={thread.id} />
        </ActionPanel>
      }
    />
  );
}
