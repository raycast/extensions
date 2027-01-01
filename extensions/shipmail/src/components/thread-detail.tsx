import { Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactElement } from "react";

import type { CommandName } from "../lib/config";
import { loadConversation, type LoadedConversation, type ThreadTarget } from "../lib/conversation";
import { firstInbound } from "../lib/reply";
import { conversationMarkdown } from "../lib/conversation-markdown";
import { inboxSelection, isUnread, newestFirst, senderOf, survivingConversationId, type MailboxRef } from "../lib/mail";
import { fetchFailure } from "../lib/errors";
import type { ViewSession } from "../lib/session";
import { ThreadActions } from "./thread-actions";

function threadTarget(
  mailbox: MailboxRef,
  requestedId: string,
  loaded: LoadedConversation,
  subject: string,
): ThreadTarget {
  const { thread, inboxFolderId } = loaded;
  const conversationId = survivingConversationId(thread, requestedId);
  const messages = newestFirst(thread.data, (message) => message.received_at);
  const inbound = firstInbound(messages, [mailbox.email, thread.address]) ?? messages[0];
  const inbox = inboxSelection(messages, inboxFolderId, conversationId);
  return {
    mailbox: { id: thread.mailbox_id, email: thread.address || mailbox.email },
    conversationId,
    subject,
    senderEmail: inbound ? senderOf(inbound).email : null,
    unread: messages.some((message) => inbox.messageIds.includes(message.id) && isUnread(message)),
    inbox,
    version: thread.version,
  };
}

export function ThreadDetail(props: {
  readonly command: CommandName;
  readonly session: ViewSession;
  readonly mailbox: MailboxRef;
  readonly conversationId: string;
  readonly subject: string;
  readonly onChanged: () => void;
}): ReactElement {
  const { data, isLoading, revalidate } = usePromise(
    (mailbox: MailboxRef, conversationId: string) => loadConversation(props.session, mailbox, conversationId),
    [props.mailbox, props.conversationId],
    { onError: fetchFailure(() => revalidate(), { permission: "mail_read", session: props.session }) },
  );
  const onChanged = () => {
    revalidate();
    props.onChanged();
  };

  const messages = data?.thread.data ?? [];
  const markdown = conversationMarkdown(props.subject, messages);
  const target = data ? threadTarget(props.mailbox, props.conversationId, data, props.subject) : undefined;

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={props.subject}
      markdown={markdown}
      metadata={
        target ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Mailbox" text={props.mailbox.email} />
            <Detail.Metadata.Label title="Reply From" text={target.mailbox.email} />
            <Detail.Metadata.Label title="Messages" text={String(messages.length)} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        target ? (
          <ThreadActions command={props.command} session={props.session} target={target} onChanged={onChanged} pushed />
        ) : undefined
      }
    />
  );
}
