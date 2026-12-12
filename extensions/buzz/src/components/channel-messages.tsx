import { useRef, useState } from "react";
import { List, ActionPanel, Action, Icon, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { BuzzClient } from "../lib/buzz-client";
import { buildChannelLink, buildMessageLink } from "../lib/buzz-link";
import { errorMessage } from "../lib/errors";
import type { Channel, Message, PageCursor } from "../lib/types";
import { ErrorView } from "./error-view";

/** How many conversations one page holds. */
const PAGE_SIZE = 50;

export function ChannelMessages({ client, channel }: { client: BuzzClient; channel: Channel }) {
  // The fetched window can be entirely thread replies whose root fell outside
  // it: it lists no messages even though the channel is not empty.
  // `fetchedCount` (raw relay events, before filtering) is what tells that
  // case apart from a genuinely empty channel, where it is 0 too.
  const [allRepliesHidden, setAllRepliesHidden] = useState(false);

  const {
    isLoading,
    data: messages,
    error,
    pagination,
  } = usePromise(
    (id: string) =>
      async ({ cursor }: { cursor?: PageCursor }) => {
        try {
          const page = await client.getMessages(id, PAGE_SIZE, cursor);
          setAllRepliesHidden(page.messages.length === 0 && page.fetchedCount > 0);
          return { data: page.messages, hasMore: page.older !== undefined, cursor: page.older };
        } catch (e) {
          if (!cursor) throw e;
          // Throwing here would make usePromise drop the messages already listed.
          await showToast({
            style: Toast.Style.Failure,
            title: "Could not load older messages",
            message: errorMessage(e),
          });
          return { data: [] as Message[], hasMore: false };
        }
      },
    [channel.id],
  );
  // Which messages have a reaction in flight. A Nostr reaction is an ordinary,
  // non-replaceable kind:7 event, so a second fire before the first resolves
  // publishes a second one. Keyed by message id, and a ref rather than state,
  // since two clicks can land in the same tick: liking a different message
  // meanwhile is still allowed, liking the same one twice is not.
  const reacting = useRef(new Set<string>());

  if (error) {
    return <ErrorView error={error} />;
  }

  async function like(msgId: string) {
    if (reacting.current.has(msgId)) return;
    reacting.current.add(msgId);
    try {
      await client.react(msgId, channel.id, "+");
      await showToast({ style: Toast.Style.Success, title: "Reaction sent" });
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Reaction failed",
        message: errorMessage(e),
      });
    } finally {
      // Released on failure too, so a reaction the relay rejected can be retried.
      reacting.current.delete(msgId);
    }
  }

  return (
    <List isLoading={isLoading} pagination={pagination} navigationTitle={channel.name || channel.id}>
      {allRepliesHidden ? (
        <List.EmptyView
          title="Only thread replies here"
          description="The most recent messages in this channel are all replies to older threads. Open it in Buzz to see them."
          actions={
            <ActionPanel>
              <Action.Open title="Open in Buzz" target={buildChannelLink(channel.id)} icon={Icon.AppWindow} />
            </ActionPanel>
          }
        />
      ) : (
        // Raycast's native filtering is on here (no onSearchTextChange), so this
        // view also stands in for "the search matched nothing", a state this
        // component cannot see. Adding onSearchTextChange to tell the two apart
        // would silently turn that filtering off, so the copy is neutral instead
        // of claiming the channel is empty when it may not be.
        <List.EmptyView
          title="No messages to show"
          description="This channel has no messages yet, or none match the current search."
        />
      )}
      {messages?.map((message) => {
        // The h tag is authoritative, but inside a channel we already know
        // which one we are viewing, so a message that lost its tag is still
        // linkable rather than losing its actions.
        const link = buildMessageLink(message.channelId || channel.id, message.id);
        return (
          <List.Item
            key={message.id}
            title={message.content || "(no content)"}
            subtitle={message.authorName}
            accessories={[
              ...(message.replyCount > 0
                ? [{ text: message.replyCount === 1 ? "1 reply" : `${message.replyCount} replies` }]
                : []),
              { date: new Date(message.createdAt * 1000) },
            ]}
            actions={
              <ActionPanel>
                <Action.Open title="Open in Buzz" target={link} icon={Icon.AppWindow} />
                <Action title="React (Like)" onAction={() => like(message.id)} />
                <Action.CopyToClipboard title="Copy Link" content={link} />
                <Action.CopyToClipboard title="Copy Message" content={message.content} />
                <Action.CopyToClipboard title="Copy Message ID" content={message.id} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
