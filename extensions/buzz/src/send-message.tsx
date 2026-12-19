import { useRef, useState } from "react";
import { List, ActionPanel, Action, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getClient } from "./lib/preferences";
import { searchPeople } from "./lib/directory";
import { matchingByName } from "./lib/text-match";
import { errorMessage } from "./lib/errors";
import { ErrorView } from "./components/error-view";
import { ComposeMessage } from "./components/compose-message";
import { INCOMPLETE_EMPTY_DESCRIPTION, INCOMPLETE_SUBTITLE, incompleteToast } from "./lib/incomplete";
import type { DirectMessage, Listing, Person } from "./lib/types";

/**
 * `launchContext` is how a widget opens this command on one channel. It holds
 * only the id: the name comes from the relay, so that a link made by somebody
 * else cannot label a channel as a different one.
 */
export default function Command({ launchContext }: { launchContext?: { channelId?: string } }) {
  const [query, setQuery] = useState("");
  const { push } = useNavigation();
  // Which people already have a conversation being opened. openDirectMessage is
  // idempotent, so a double fire is not data corruption, but it pushes a second
  // composer for the same conversation onto the navigation stack and the user
  // has to press Back twice to get out. A ref rather than state, since two
  // clicks can land in the same tick.
  const opening = useRef(new Set<string>());

  const { isLoading, data, error } = usePromise(async () => {
    const client = getClient();
    // Channels decide whether this command works at all, so a failure there is
    // fatal and reaches ErrorView. Conversations are additive: posting to a
    // channel shipped long before DMs existed and must not stop working because
    // a DM query failed, so that one degrades to an empty section plus a toast.
    // Set Status draws the same line around its own status fetch.
    // The failure is recorded here and toasted after Promise.all, because
    // Raycast shows one toast at a time and the incomplete toasts below would
    // otherwise replace it, leaving no Direct Messages section and no reason.
    let conversationsError: unknown;
    let conversationsFailed = false;
    const [channels, conversations] = await Promise.all([
      client.listChannels(),
      client.listDirectMessages().catch((e: unknown): Listing<DirectMessage> => {
        conversationsFailed = true;
        conversationsError = e;
        // Not a partial list but no list at all, and the toast below says so;
        // flagging it incomplete too would stack a second warning.
        return { items: [], complete: true };
      }),
    ]);
    if (conversationsFailed) {
      // Incomplete sections still carry their lasting subtitle, so the failure
      // takes the one toast slot.
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not load conversations",
        message: errorMessage(conversationsError),
      });
    } else {
      if (!channels.complete) await showToast(incompleteToast("Channel"));
      if (!conversations.complete) await showToast(incompleteToast("Conversation"));
    }
    return {
      client,
      channels: channels.items,
      conversations: conversations.items,
      channelsComplete: channels.complete,
      conversationsComplete: conversations.complete,
    };
  });

  const hasQuery = query.trim() !== "";

  // A directory search failing must not take the whole command down with it:
  // the channels and conversations already on screen are still usable, so the
  // failure is caught here and reported as a toast rather than thrown. `execute`
  // gates the fetch on non-blank input, rather than short-circuiting inside the
  // function body, so `people.data` genuinely starts undefined the first time a
  // search fires: that keeps the `?? []` below a real branch instead of one no
  // test (or real usage) could ever take the other side of.
  const people = usePromise(
    async (q: string) => {
      try {
        // searchPeople trims its query itself, so q is passed through as-is.
        return await searchPeople(getClient(), q);
      } catch (e) {
        await showToast({ style: Toast.Style.Failure, title: "People search failed", message: errorMessage(e) });
        return [] as Person[];
      }
    },
    [query],
    { execute: hasQuery },
  );

  if (error) {
    return <ErrorView error={error} />;
  }

  if (launchContext?.channelId) {
    if (!data) return <List isLoading />;
    const channel = data.channels.find(({ id }) => id === launchContext.channelId);
    const conversation = data.conversations.find(({ channelId }) => channelId === launchContext.channelId);
    const destination = conversation?.name ?? (channel && (channel.name || channel.id));
    // One that is gone, or archived since, leaves the list to choose from.
    if (destination) {
      return <ComposeMessage client={data.client} channelId={launchContext.channelId} destination={destination} />;
    }
  }

  return (
    <List
      isLoading={isLoading || people.isLoading}
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search channels, conversations and people"
    >
      {/* Supplying onSearchTextChange turns Raycast's own filtering off, and it
          stays off: that filter also reads the subtitle, so a channel could come
          first because of its description and Enter would write to the wrong
          place. Channels and conversations are matched by name below, and People
          are what the relay matched. */}
      {/* Two different states reach the same empty view: a relay with nothing on
          it, and a search that matched nothing. This command already tracks the
          query, so it can tell them apart and must, rather than telling someone
          who just searched that the relay is bare. */}
      {hasQuery ? (
        <List.EmptyView
          title="No matches"
          description={
            data && !(data.channelsComplete && data.conversationsComplete)
              ? INCOMPLETE_EMPTY_DESCRIPTION
              : "No channel, conversation or person matches this search"
          }
        />
      ) : (
        <List.EmptyView
          title="Nothing to write to"
          description={
            data && !(data.channelsComplete && data.conversationsComplete)
              ? INCOMPLETE_EMPTY_DESCRIPTION
              : "No channels or conversations on this relay"
          }
        />
      )}

      {data && (
        <List.Section title="Channels" subtitle={data.channelsComplete ? undefined : INCOMPLETE_SUBTITLE}>
          {matchingByName(data.channels, (channel) => channel.name || channel.id, query).map((channel) => (
            <List.Item
              key={channel.id}
              title={channel.name || channel.id}
              subtitle={channel.about}
              icon={Icon.Hashtag}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Write Message"
                    icon={Icon.Pencil}
                    target={
                      <ComposeMessage
                        client={data.client}
                        channelId={channel.id}
                        destination={channel.name || channel.id}
                        navigationTitle={`Message ${channel.name || channel.id}`}
                      />
                    }
                  />
                  <Action.CopyToClipboard title="Copy Channel ID" content={channel.id} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {data && (
        <List.Section title="Direct Messages" subtitle={data.conversationsComplete ? undefined : INCOMPLETE_SUBTITLE}>
          {matchingByName(data.conversations, (conversation) => conversation.name, query).map((conversation) => (
            <List.Item
              key={conversation.channelId}
              title={conversation.name}
              icon={Icon.Person}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Write Message"
                    icon={Icon.Pencil}
                    target={
                      <ComposeMessage
                        client={data.client}
                        channelId={conversation.channelId}
                        destination={conversation.name}
                        navigationTitle={`Message ${conversation.name}`}
                      />
                    }
                  />
                  <Action.CopyToClipboard title="Copy Channel ID" content={conversation.channelId} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      {data && hasQuery && (
        <List.Section title="People">
          {(people.data ?? []).map((person) => (
            <List.Item
              key={person.pubkey}
              title={person.name}
              subtitle={person.pubkey.slice(0, 8)}
              icon={Icon.PersonCircle}
              actions={
                <ActionPanel>
                  <Action
                    title="Write Message"
                    icon={Icon.Pencil}
                    onAction={async () => {
                      if (opening.current.has(person.pubkey)) return;
                      opening.current.add(person.pubkey);
                      try {
                        // Idempotent: an existing conversation comes back rather than a new one.
                        const channelId = await data.client.openDirectMessage(person.pubkey);
                        push(
                          <ComposeMessage
                            client={data.client}
                            channelId={channelId}
                            destination={person.name}
                            navigationTitle={`Message ${person.name}`}
                          />,
                        );
                      } catch (e) {
                        await showToast({
                          style: Toast.Style.Failure,
                          title: "Could not open the conversation",
                          message: errorMessage(e),
                        });
                      } finally {
                        // Released on failure too, so a conversation the relay
                        // refused to open can be tried again.
                        opening.current.delete(person.pubkey);
                      }
                    }}
                  />
                  <Action.CopyToClipboard title="Copy Public Key" content={person.pubkey} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
