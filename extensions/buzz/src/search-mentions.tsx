import { useState } from "react";
import { List, ActionPanel, Action, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getClient } from "./lib/preferences";
import { buildMessageLink } from "./lib/buzz-link";
import { matchesMention } from "./lib/mentions";
import { ErrorView } from "./components/error-view";
import type { Listing, Mention } from "./lib/types";

/** What an empty list means, which depends on whether there was anything to filter. */
function emptyView(mentions?: Listing<Mention>) {
  if (!mentions) return <List.EmptyView title="Looking for your mentions" />;
  if (mentions.complete && mentions.items.length === 0) {
    return <List.EmptyView title="No mentions yet" description="Messages that tag you will show up here." />;
  }
  return (
    <List.EmptyView
      title="No matches"
      description={
        mentions.complete
          ? "None of your mentions match this search."
          : "Only your latest mentions were searched, so an older one may still match. Search Messages goes further back."
      }
    />
  );
}

export default function Command() {
  const [query, setQuery] = useState("");
  const { isLoading, data, error, revalidate } = usePromise(async () => getClient().listMentions());

  if (error) {
    return <ErrorView error={error} />;
  }

  return (
    <List isLoading={isLoading} onSearchTextChange={setQuery} searchBarPlaceholder="Search by person, channel or words">
      {emptyView(data)}
      <List.Section title={data?.complete === false ? `Latest ${data.items.length} mentions` : "Mentions"}>
        {data?.items
          .filter((mention) => matchesMention(mention, query))
          .map((mention) => {
            // Without a channel there is nothing the Buzz app could open.
            const link = mention.channelId ? buildMessageLink(mention.channelId, mention.id) : null;
            return (
              <List.Item
                key={mention.id}
                title={mention.content || "(no content)"}
                subtitle={[mention.authorName, mention.place].filter(Boolean).join(" · ")}
                accessories={[{ date: new Date(mention.createdAt * 1000) }]}
                actions={
                  <ActionPanel>
                    {link && <Action.Open title="Open in Buzz" target={link} icon={Icon.AppWindow} />}
                    {link && <Action.CopyToClipboard title="Copy Link" content={link} />}
                    <Action.CopyToClipboard title="Copy Message" content={mention.content} />
                    <Action.CopyToClipboard title="Copy Message ID" content={mention.id} />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
      </List.Section>
    </List>
  );
}
