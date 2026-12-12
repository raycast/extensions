import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { ListWidget, MAX_WIDGET_ITEMS, OpenCommand } from "../components/list-widget";
import { buildMessageLink } from "../lib/buzz-link";
import { oneLine, shortAge } from "../lib/widget-text";

export default function RecentMentions() {
  const now = Math.floor(Date.now() / 1000);
  return (
    <ListWidget
      load={(client) => client.listMentions(MAX_WIDGET_ITEMS)}
      emptyState={({ complete }) =>
        complete
          ? { title: "No mentions yet", subtitle: "Messages that tag you will show up here" }
          : { title: "No recent mentions", subtitle: "Search Messages goes further back" }
      }
      actions={<OpenCommand name="search-mentions" title="Search Mentions" icon={Icon.MagnifyingGlass} />}
    >
      {({ items }) =>
        items.map((mention) => (
          <Widget.List.Item
            key={mention.id}
            id={mention.id}
            title={`${mention.authorName}: ${oneLine(mention.content)}`}
            accessories={[{ text: shortAge(mention.createdAt, now), tooltip: mention.place }]}
            actions={
              // Without a channel there is nothing the Buzz app could open.
              mention.channelId ? (
                <ActionPanel>
                  <Action.Open
                    title="Open in Buzz"
                    target={buildMessageLink(mention.channelId, mention.id)}
                    icon={Icon.AppWindow}
                  />
                </ActionPanel>
              ) : undefined
            }
          />
        ))
      }
    </ListWidget>
  );
}
