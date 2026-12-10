import { Action, ActionPanel, Icon, showToast, Toast, Keyboard } from "@raycast/api";
import type { ReactElement } from "react";

import type { CommandName } from "../lib/config";
import {
  messagesLabel,
  moveMessages,
  nextMondayAtNine,
  organizeFailure,
  readStateActions,
  setRead,
  tomorrowAtNine,
  updateAttention,
  type ThreadTarget,
} from "../lib/conversation";
import { showFailure, showPermissionFailure } from "../lib/errors";
import { isPermissionError } from "../lib/permission";
import { conversationUrl, formatDate } from "../lib/mail";
import type { ViewSession } from "../lib/session";
import { AccountActions } from "./account-actions";
import { FollowUpForm } from "./follow-up-form";
import { ReplyForm } from "./reply-form";

type Titles = {
  readonly progress: string;
  readonly success: string;
  readonly failure: string;
  readonly partialTitle?: (done: number, total: number) => string;
};

async function run(
  session: ViewSession,
  titles: Titles,
  task: () => Promise<void>,
  onChanged: () => void,
): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: titles.progress });
  try {
    await task();
    toast.style = Toast.Style.Success;
    toast.title = titles.success;
    return true;
  } catch (error) {
    toast.hide();
    const failure = organizeFailure(error, titles.failure, titles.partialTitle);
    const need = { permission: failure.permission, session };
    await (failure.partial && isPermissionError(failure.reason)
      ? showPermissionFailure(need, failure.title)
      : showFailure(failure.title, failure.reason, need));
    return false;
  } finally {
    onChanged();
  }
}

function ConversationActions(props: {
  readonly session: ViewSession;
  readonly target: ThreadTarget;
  readonly conversationId: string;
  readonly onChanged: () => void;
}): ReactElement {
  const { session, target, onChanged } = props;
  const followUp = (date: Date) =>
    run(
      session,
      {
        progress: "Setting follow-up",
        success: `Follow-up set for ${formatDate(date.toISOString())}`,
        failure: "Could not set the follow-up",
      },
      () => updateAttention(session, target, { follow_up_at: date.toISOString() }),
      onChanged,
    );
  return (
    <>
      <Action.Push
        title="Reply"
        icon={Icon.Reply}
        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
        target={
          <ReplyForm session={session} target={target} conversationId={props.conversationId} onSent={onChanged} />
        }
      />
      <Action
        title="Mark Done"
        icon={Icon.Checkmark}
        shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
        onAction={() =>
          run(
            session,
            { progress: "Marking done", success: "Marked done", failure: "Could not mark it done" },
            () => updateAttention(session, target, { done: true }),
            onChanged,
          )
        }
      />
      <ActionPanel.Submenu title="Set Follow-Up" icon={Icon.Alarm} shortcut={{ modifiers: ["cmd"], key: "f" }}>
        <Action title="Tomorrow at 9:00" onAction={() => followUp(tomorrowAtNine())} />
        <Action title="Next Monday at 9:00" onAction={() => followUp(nextMondayAtNine())} />
        <Action.Push title="Custom Date…" target={<FollowUpForm onPick={followUp} />} />
      </ActionPanel.Submenu>
    </>
  );
}

function InboxActions(props: {
  readonly session: ViewSession;
  readonly target: ThreadTarget;
  readonly onChanged: () => void;
}): ReactElement | null {
  const { session, target, onChanged } = props;
  const knownCount = target.inbox === "load" ? null : target.inbox.messageIds.length;
  if (knownCount === 0) return null;
  const readStates = readStateActions(target.unread);
  return (
    <>
      <Action
        title={messagesLabel("Archive", knownCount)}
        icon={Icon.Box}
        shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
        onAction={() =>
          run(
            session,
            {
              progress: "Archiving",
              success: "Archived",
              failure: "Could not archive",
              partialTitle: (done, total) => `Archived ${done} of ${total} messages`,
            },
            () => moveMessages(session, target, "archive"),
            onChanged,
          )
        }
      />
      <Action
        title={`${messagesLabel("Move", knownCount)} to Trash`}
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        shortcut={{ modifiers: ["ctrl"], key: "x" }}
        onAction={() =>
          run(
            session,
            {
              progress: "Moving to Trash",
              success: "Moved to Trash",
              failure: "Could not move to Trash",
              partialTitle: (done, total) => `Moved ${done} of ${total} messages to Trash`,
            },
            () => moveMessages(session, target, "trash"),
            onChanged,
          )
        }
      />
      {readStates.map((read) => (
        <Action
          key={read ? "read" : "unread"}
          title={read ? "Mark Read" : "Mark Unread"}
          icon={read ? Icon.Eye : Icon.EyeDisabled}
          shortcut={
            read || readStates.length === 1
              ? { modifiers: ["cmd", "shift"], key: "u" }
              : { modifiers: ["cmd", "opt"], key: "u" }
          }
          onAction={() =>
            run(
              session,
              {
                progress: read ? "Marking read" : "Marking unread",
                success: read ? "Marked read" : "Marked unread",
                failure: "Could not change the read state",
                partialTitle: (done, total) => `Marked ${done} of ${total} messages ${read ? "read" : "unread"}`,
              },
              () => setRead(session, target, read),
              onChanged,
            )
          }
        />
      ))}
    </>
  );
}

export function ThreadActions(props: {
  readonly command: CommandName;
  readonly session: ViewSession;
  readonly target: ThreadTarget;
  readonly onChanged: () => void;
  readonly open?: ReactElement | undefined;
  readonly pushed?: boolean;
}): ReactElement {
  const { session, target, onChanged } = props;
  const { conversationId } = target;
  const copyFirst = !props.open && !conversationId;
  const copySender = target.senderEmail ? (
    <Action.CopyToClipboard title="Copy Sender" content={target.senderEmail} shortcut={Keyboard.Shortcut.Common.Copy} />
  ) : null;
  return (
    <ActionPanel title={target.subject}>
      <ActionPanel.Section>
        {copyFirst ? (copySender ?? <Action.CopyToClipboard title="Copy Subject" content={target.subject} />) : null}
        {props.open ? (
          <Action.Push
            title={conversationId ? "Open Conversation" : "Open Message"}
            icon={Icon.Envelope}
            target={props.open}
          />
        ) : null}
        {conversationId ? (
          <ConversationActions
            session={session}
            target={target}
            conversationId={conversationId}
            onChanged={onChanged}
          />
        ) : null}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <InboxActions session={session} target={target} onChanged={onChanged} />
        {conversationId ? (
          <Action.OpenInBrowser
            title="Open in Shipmail"
            url={conversationUrl(session.organization.id, conversationId, target.mailbox.email)}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        ) : null}
        {copyFirst ? null : copySender}
      </ActionPanel.Section>
      {props.pushed ? null : <AccountActions command={props.command} session={session} />}
    </ActionPanel>
  );
}
