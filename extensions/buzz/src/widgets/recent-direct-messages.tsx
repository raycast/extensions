import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { ListWidget, MAX_WIDGET_ITEMS, OpenCommand } from "../components/list-widget";
import { buildChannelLink } from "../lib/buzz-link";
import { oneLine, shortAge } from "../lib/widget-text";
import type { RecentConversation } from "../lib/types";

/** Who the conversation is with and the last message, with its writer unless that can only be the other person. */
function lastWords({ name, lastMessage, lastMessageIsMine, participants }: RecentConversation): string {
  const text = oneLine(lastMessage.content);
  if (lastMessageIsMine) return `${name} · You: ${text}`;
  return participants.length > 1 ? `${name} · ${lastMessage.authorName}: ${text}` : `${name}: ${text}`;
}

export default function RecentDirectMessages() {
  const now = Math.floor(Date.now() / 1000);
  return (
    <ListWidget
      load={(client) => client.listRecentConversations(MAX_WIDGET_ITEMS)}
      emptyState={({ complete }) =>
        complete
          ? { title: "No direct messages yet", subtitle: "Send a message to start a conversation" }
          : {
              title: "No direct messages to show",
              subtitle: "There were more conversations than this widget could read",
            }
      }
      actions={<OpenCommand name="send-message" title="Send Message" icon={Icon.Pencil} />}
    >
      {({ items }) =>
        items.map((conversation) => (
          <Widget.List.Item
            key={conversation.channelId}
            id={conversation.channelId}
            title={lastWords(conversation)}
            accessories={[{ text: shortAge(conversation.lastMessage.createdAt, now) }]}
            actions={
              <ActionPanel>
                <Action.Open
                  title="Open in Buzz"
                  target={buildChannelLink(conversation.channelId)}
                  icon={Icon.AppWindow}
                />
                <OpenCommand
                  name="send-message"
                  title="Write Message"
                  icon={Icon.Pencil}
                  context={{ channelId: conversation.channelId }}
                />
              </ActionPanel>
            }
          />
        ))
      }
    </ListWidget>
  );
}
