import { List, ActionPanel, Action, Icon, Keyboard, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getClient } from "./lib/preferences";
import { ErrorView } from "./components/error-view";
import { ChannelMessages } from "./components/channel-messages";
import { buildChannelLink } from "./lib/buzz-link";
import { INCOMPLETE_SUBTITLE } from "./lib/incomplete";
import type { UnreadChannel, UnreadListing } from "./lib/types";

/**
 * How far the counts can be trusted: a lasting subtitle and a toast, or nothing
 * when they are whole. Missing messages come first, since a count that is too
 * low is the one that makes somebody miss something.
 */
function warning({ complete, readStateComplete }: UnreadListing) {
  if (!complete) {
    return {
      subtitle: INCOMPLETE_SUBTITLE,
      title: "Unread counts may be incomplete",
      message: "There are more recent messages than this extension could read.",
    };
  }
  if (!readStateComplete) {
    return {
      subtitle: "Counts may be too high",
      title: "Unread counts may be too high",
      message: "Part of what Buzz stored about what you have read could not be opened.",
    };
  }
  return undefined;
}

function accessories({ count, mentions, latestAt }: UnreadChannel): List.Item.Accessory[] {
  // Nothing new in it, so it is here only because it was marked unread by hand.
  if (latestAt === undefined) return [{ text: "Marked unread" }];
  return [
    ...(mentions > 0 ? [{ text: mentions === 1 ? "1 mention" : `${mentions} mentions` }] : []),
    { text: `${count} unread` },
    { date: new Date(latestAt * 1000) },
  ];
}

export default function Command() {
  const { isLoading, data, error, revalidate } = usePromise(async () => {
    const client = getClient();
    const listing = await client.listUnread();
    const problem = warning(listing);
    if (problem) {
      await showToast({ style: Toast.Style.Failure, title: problem.title, message: problem.message });
    }
    return { client, items: listing.items, complete: listing.complete, subtitle: problem?.subtitle };
  });

  if (error) {
    return <ErrorView error={error} />;
  }

  const rows = (isDm: boolean) =>
    data?.items
      .filter((item) => item.isDm === isDm)
      .map((item) => (
        <List.Item
          key={item.channel.id}
          title={item.channel.name}
          accessories={accessories(item)}
          actions={
            <ActionPanel>
              <Action.Open title="Open in Buzz" target={buildChannelLink(item.channel.id)} icon={Icon.AppWindow} />
              <Action.Push
                title="Show Messages"
                target={<ChannelMessages client={data.client} channel={item.channel} />}
              />
              <Action.CopyToClipboard title="Copy Channel ID" content={item.channel.id} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ));

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter unread">
      {data ? (
        // Raycast's native filtering is on here, so this also covers "the filter
        // matched nothing", which this command cannot see; see search-channels.tsx.
        <List.EmptyView
          title="Nothing unread to show"
          description={
            data.complete
              ? "You are caught up, or nothing matches the current filter."
              : "There are more recent messages than this extension could read, so something unread may be missing."
          }
        />
      ) : (
        <List.EmptyView title="Counting unread messages" />
      )}
      <List.Section title="Direct Messages" subtitle={data?.subtitle}>
        {rows(true)}
      </List.Section>
      <List.Section title="Channels" subtitle={data?.subtitle}>
        {rows(false)}
      </List.Section>
    </List>
  );
}
