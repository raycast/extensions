import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { ListWidget, MAX_WIDGET_ITEMS, OpenCommand } from "../components/list-widget";
import { buildChannelLink } from "../lib/buzz-link";
import type { UnreadChannel, UnreadListing } from "../lib/types";

/** Conversations and mentions before the rest, because a small card shows three rows. */
function forMeFirst(items: UnreadChannel[]): UnreadChannel[] {
  const isForMe = ({ isDm, mentions }: UnreadChannel) => isDm || mentions > 0;
  return [...items.filter(isForMe), ...items.filter((item) => !isForMe(item))];
}

/** A card has no room for a warning, so a count that may be off says so itself. */
function unreadCount(count: number, { complete, readStateComplete }: UnreadListing) {
  if (!complete) return { text: `${count}+`, tooltip: `At least ${count} unread` };
  if (!readStateComplete) return { text: `~${count}`, tooltip: `Up to ${count} unread` };
  return { text: String(count), tooltip: `${count} unread` };
}

function accessories({ count, mentions, latestAt }: UnreadChannel, listing: UnreadListing): Widget.Accessory[] {
  // Nothing new in it, so it is here only because it was marked unread by hand.
  if (latestAt === undefined) return [{ icon: Icon.Dot, tooltip: "Marked unread" }];
  const total = unreadCount(count, listing);
  if (mentions === 0) return [total];
  const tagged = {
    icon: Icon.AtSymbol,
    text: String(mentions),
    tooltip: mentions === 1 ? "1 mention" : `${mentions} mentions`,
  };
  // "@ 1 1" says nothing that "@ 1" does not.
  return total.text === tagged.text ? [tagged] : [tagged, total];
}

export default function UnreadMessages() {
  return (
    <ListWidget
      load={(client) => client.listUnread()}
      emptyState={({ complete }) =>
        complete
          ? { title: "Nothing unread", subtitle: "You are caught up in Buzz" }
          : { title: "Nothing unread to show", subtitle: "There were more messages than this widget could read" }
      }
      actions={<OpenCommand name="browse-unread-messages" title="Browse Unread Messages" icon={Icon.List} />}
    >
      {(listing) =>
        forMeFirst(listing.items)
          .slice(0, MAX_WIDGET_ITEMS)
          .map((item) => (
            <Widget.List.Item
              key={item.channel.id}
              id={item.channel.id}
              title={item.channel.name}
              icon={item.isDm ? Icon.Person : Icon.Hashtag}
              accessories={accessories(item, listing)}
              actions={
                <ActionPanel>
                  <Action.Open title="Open in Buzz" target={buildChannelLink(item.channel.id)} icon={Icon.AppWindow} />
                </ActionPanel>
              }
            />
          ))
      }
    </ListWidget>
  );
}
