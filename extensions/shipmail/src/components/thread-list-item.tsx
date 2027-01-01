import { Color, Icon, List } from "@raycast/api";
import type { ReactElement } from "react";

import type { CommandName } from "../lib/config";
import { targetOf } from "../lib/conversation";
import { NEEDS_YOU_STATES, type ThreadItem } from "../lib/mail";
import type { ViewSession } from "../lib/session";
import { MessageDetail } from "./message-detail";
import { ThreadActions } from "./thread-actions";
import { ThreadDetail } from "./thread-detail";

const STATE_LABELS = { needs_reply: "Needs reply", follow_up_due: "Follow-up due" } as const;

function stateTag(item: ThreadItem): List.Item.Accessory | undefined {
  const state = NEEDS_YOU_STATES.find((needsYou) => needsYou === item.attention?.state);
  return state ? { tag: { value: STATE_LABELS[state], color: Color.Yellow } } : undefined;
}

export function ThreadListItem(props: {
  readonly command: CommandName;
  readonly session: ViewSession;
  readonly item: ThreadItem;
  readonly showMailbox: boolean;
  readonly onChanged: () => void;
}): ReactElement {
  const { item } = props;
  const tag = stateTag(item);
  const target = targetOf(item);
  return (
    <List.Item
      title={item.subject}
      subtitle={item.senderName ?? item.senderEmail ?? undefined}
      icon={item.unread ? { source: Icon.CircleFilled, tintColor: Color.Yellow } : Icon.Envelope}
      keywords={[item.senderEmail ?? "", item.mailbox.email]}
      accessories={[
        ...(tag ? [tag] : []),
        ...(props.showMailbox ? [{ text: item.mailbox.email }] : []),
        { date: new Date(item.date) },
      ]}
      actions={
        <ThreadActions
          command={props.command}
          session={props.session}
          target={target}
          onChanged={props.onChanged}
          open={
            item.conversationId ? (
              <ThreadDetail
                command={props.command}
                session={props.session}
                mailbox={item.mailbox}
                conversationId={item.conversationId}
                subject={item.subject}
                onChanged={props.onChanged}
              />
            ) : item.messageId ? (
              <MessageDetail
                command={props.command}
                session={props.session}
                target={target}
                messageId={item.messageId}
                onChanged={props.onChanged}
              />
            ) : undefined
          }
        />
      }
    />
  );
}
