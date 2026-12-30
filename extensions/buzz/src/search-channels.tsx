import { List, ActionPanel, Action, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getClient } from "./lib/preferences";
import { ErrorView } from "./components/error-view";
import { ChannelMessages } from "./components/channel-messages";
import { buildChannelLink } from "./lib/buzz-link";
import { setFeedChannel } from "./lib/feed-channel";
import type { Channel } from "./lib/types";
import { INCOMPLETE_EMPTY_DESCRIPTION, INCOMPLETE_SUBTITLE, incompleteToast } from "./lib/incomplete";

/** Puts a channel in the Channel Feed widget, then shows Root Search, where its card is. */
async function showInFeed({ id, name }: Channel) {
  await setFeedChannel(id);
  await showToast({ style: Toast.Style.Success, title: `Channel Feed now shows ${name || id}` });
  await popToRoot();
}

/** The Channel Feed widget opens this command with `chooseFeedChannel`, so that Enter chooses its channel. */
export default function Command({ launchContext }: { launchContext?: { chooseFeedChannel?: boolean } }) {
  const choosing = launchContext?.chooseFeedChannel === true;
  const { isLoading, data, error } = usePromise(async () => {
    const client = getClient();
    const { items: channels, complete } = await client.listChannels();
    // The walk stopped before the relay ran out (see BuzzClient.queryAll), so
    // say so rather than present a partial list as the whole one.
    if (!complete) await showToast(incompleteToast("Channel"));
    return { client, channels, complete };
  });

  if (error) {
    return <ErrorView error={error} />;
  }

  const incomplete = data?.complete === false;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={choosing ? "Choose a channel for Channel Feed" : "Filter channels"}
    >
      {/* Raycast's native filtering is on here (no onSearchTextChange), so this
          view also covers "the filter matched nothing", a state this command
          cannot see. Adding onSearchTextChange to tell the two apart would
          silently turn that filtering off, so the copy is neutral instead of
          claiming the relay has no channels when it may have plenty. */}
      <List.EmptyView
        title="No channels to show"
        description={
          incomplete ? INCOMPLETE_EMPTY_DESCRIPTION : "This relay has no channels, or none match the current filter."
        }
      />
      {/* A section only so an incomplete walk has a lasting place to say so. */}
      <List.Section title="Channels" subtitle={incomplete ? INCOMPLETE_SUBTITLE : undefined}>
        {/* Guarded once, on `data` itself, rather than per row: inside the map
            `data` is necessarily present, so `data.client` needs no second hop. */}
        {data &&
          data.channels.map((channel) => {
            const show = <Action title="Show in Channel Feed" icon={Icon.List} onAction={() => showInFeed(channel)} />;
            return (
              <List.Item
                key={channel.id}
                title={channel.name || channel.id}
                subtitle={channel.about}
                actions={
                  <ActionPanel>
                    {choosing && show}
                    <Action.Open title="Open in Buzz" target={buildChannelLink(channel.id)} icon={Icon.AppWindow} />
                    <Action.Push
                      title="Show Messages"
                      target={<ChannelMessages client={data.client} channel={channel} />}
                    />
                    {!choosing && show}
                    <Action.CopyToClipboard title="Copy Channel ID" content={channel.id} />
                  </ActionPanel>
                }
              />
            );
          })}
      </List.Section>
    </List>
  );
}
