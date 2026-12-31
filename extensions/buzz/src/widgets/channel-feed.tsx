import { useEffect, useState } from "react";
import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { ListWidget, MAX_WIDGET_ITEMS, OpenCommand } from "../components/list-widget";
import { buildChannelLink, buildMessageLink } from "../lib/buzz-link";
import { getFeedChannel } from "../lib/feed-channel";
import { oneLine, shortAge } from "../lib/widget-text";
import type { Message } from "../lib/types";

function accessories({ replyCount, createdAt }: Message, now: number): Widget.Accessory[] {
  const replies = {
    icon: Icon.SpeechBubble,
    text: String(replyCount),
    tooltip: replyCount === 1 ? "1 reply" : `${replyCount} replies`,
  };
  return [...(replyCount > 0 ? [replies] : []), { text: shortAge(createdAt, now) }];
}

/** Opens Search Channels, where Enter then puts a channel in this widget. */
function ChooseChannel({ title }: { title: string }) {
  return <OpenCommand name="search-channels" title={title} icon={Icon.Hashtag} context={{ chooseFeedChannel: true }} />;
}

function Feed({ channelId }: { channelId: string }) {
  const now = Math.floor(Date.now() / 1000);
  return (
    <ListWidget
      load={(client) => client.getMessages(channelId, MAX_WIDGET_ITEMS)}
      emptyState={({ fetchedCount }) =>
        fetchedCount > 0
          ? { title: "Only thread replies here", subtitle: "Open the channel in Buzz to see them" }
          : { title: "No messages yet" }
      }
      actions={
        <>
          <Action.Open title="Open Channel in Buzz" target={buildChannelLink(channelId)} icon={Icon.AppWindow} />
          <OpenCommand name="send-message" title="Write Message" icon={Icon.Pencil} context={{ channelId }} />
          <ChooseChannel title="Change Channel" />
        </>
      }
    >
      {({ messages }) =>
        messages.map((message) => (
          <Widget.List.Item
            key={message.id}
            id={message.id}
            title={`${message.authorName}: ${oneLine(message.content)}`}
            accessories={accessories(message, now)}
            actions={
              <ActionPanel>
                <Action.Open
                  title="Open in Buzz"
                  target={buildMessageLink(message.channelId || channelId, message.id)}
                  icon={Icon.AppWindow}
                />
              </ActionPanel>
            }
          />
        ))
      }
    </ListWidget>
  );
}

export default function ChannelFeed() {
  // undefined until it has been read, null when none was chosen.
  const [channelId, setChannelId] = useState<string | null>();

  // Raycast keeps a card running for five seconds after it is hidden, which is
  // long enough to choose another channel, so look again while it runs.
  useEffect(() => {
    const look = async () => setChannelId(await getFeedChannel());
    void look();
    const timer = setInterval(look, 1000);
    return () => clearInterval(timer);
  }, []);

  if (channelId) return <Feed key={channelId} channelId={channelId} />;
  return (
    <Widget.List
      isLoading={channelId === undefined}
      actions={
        <ActionPanel>
          <ChooseChannel title="Choose Channel" />
        </ActionPanel>
      }
    >
      {channelId === null && <Widget.EmptyState title="No channel chosen" subtitle="Press Enter to choose one" />}
    </Widget.List>
  );
}
