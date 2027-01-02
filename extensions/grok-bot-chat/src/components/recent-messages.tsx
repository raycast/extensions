import { Detail } from "@raycast/api";
import { renderMessages } from "../lib/messages";
import type { Bot, Message } from "../lib/types";

export function RecentMessages(props: { bot: Bot; messages: Message[] }) {
  const { bot, messages } = props;
  const markdown =
    bot.source === "manual" && messages.length === 0
      ? `# ${bot.name.replace(/\s+/g, " ").trim()}\n\nRecent messages appear when Grok Bot's local cache can be read. This bot was added by hand, so open its chat in Grok Bot to read the thread.`
      : renderMessages(bot.name, messages);

  return (
    <Detail
      navigationTitle="Recent Messages"
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Bot ID" text={bot.id} />
          {bot.unreadCount != null ? <Detail.Metadata.Label title="Unread" text={String(bot.unreadCount)} /> : null}
          {bot.pinned != null ? <Detail.Metadata.Label title="Pinned" text={bot.pinned ? "Yes" : "No"} /> : null}
          <Detail.Metadata.Label title="Source" text={bot.source === "local" ? "On this Mac" : "Added by you"} />
        </Detail.Metadata>
      }
    />
  );
}
