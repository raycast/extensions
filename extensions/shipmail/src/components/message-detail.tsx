import { Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactElement } from "react";

import type { CommandName } from "../lib/config";
import type { ThreadTarget } from "../lib/conversation";
import { fetchFailure } from "../lib/errors";
import { inboxFolderId } from "../lib/inbox";
import { isInFolder, isUnread, senderOf } from "../lib/mail";
import type { ViewSession } from "../lib/session";
import { ThreadActions } from "./thread-actions";
import { conversationMarkdown } from "../lib/conversation-markdown";

export function MessageDetail(props: {
  readonly command: CommandName;
  readonly session: ViewSession;
  readonly target: ThreadTarget;
  readonly messageId: string;
  readonly onChanged: () => void;
}): ReactElement {
  const { mailbox, subject } = props.target;
  const { data, isLoading, revalidate } = usePromise(
    async (mailboxId: string, messageId: string) => {
      const [message, folderId] = await Promise.all([
        props.session.client.mailboxes.getInboxMessage(mailboxId, messageId),
        inboxFolderId(props.session, mailboxId),
      ]);
      return { message, inboxFolderId: folderId };
    },
    [mailbox.id, props.messageId],
    { onError: fetchFailure(() => revalidate(), { permission: "mail_read", session: props.session }) },
  );
  const onChanged = () => {
    revalidate();
    props.onChanged();
  };

  let actions: ReactElement | undefined;
  if (data) {
    const { message, inboxFolderId } = data;
    const target: ThreadTarget = {
      ...props.target,
      senderEmail: senderOf(message).email,
      unread: isUnread(message),
      inbox: { folderId: inboxFolderId, messageIds: isInFolder(message, inboxFolderId) ? [message.id] : [] },
    };
    actions = (
      <ThreadActions command={props.command} session={props.session} target={target} onChanged={onChanged} pushed />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={subject}
      markdown={conversationMarkdown(subject, data ? [data.message] : [])}
      actions={actions}
    />
  );
}
