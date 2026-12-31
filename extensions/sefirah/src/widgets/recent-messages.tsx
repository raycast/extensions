import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getContactBook, getConversations, relativeTime } from "../lib/sefirah";
import { errorState, openCommand, openSefirah } from "../lib/ui";

export default function RecentMessagesWidget() {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async () => getConversations(await getContactBook(), 12),
    [],
    // Widgets can't show toasts during a refresh; the error is rendered on the card below.
    { onError: () => {} },
  );
  // useCachedPromise keeps the last data after a failed refresh; don't show it as current.
  const conversations = error ? [] : (data ?? []);
  const empty = error
    ? errorState(error)
    : { title: "No messages", subtitle: "Texts synced from your phone show here" };

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {error ? (
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
          ) : (
            <Action title="Open Messages" icon={Icon.Message} onAction={openCommand("messages")} />
          )}
          <Action title="Open Sefirah" icon={Icon.Mobile} onAction={openSefirah} />
          {!error && <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />}
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {conversations.map((c) => (
        <Widget.List.Item
          key={c.key}
          id={c.key}
          title={c.title}
          subtitle={c.lastMessage.replace(/\s+/g, " ") || "Attachment"}
          icon={{
            value: c.unread ? { source: Icon.CircleFilled, tintColor: Color.Blue } : Icon.Message,
            tooltip: c.unread ? "Unread" : "Read",
          }}
          accessories={[{ text: relativeTime(c.lastMessageAt), tooltip: c.lastMessageAt.toLocaleString() }]}
          actions={
            <ActionPanel>
              <Action
                title="Open Conversation"
                icon={Icon.Message}
                onAction={openCommand("messages", { conversationKey: c.key })}
              />
              <Action.CopyToClipboard title="Copy Last Message" content={c.lastMessage} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
