import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getContactBook, getConversations, launchSefirah, relativeTime } from "../lib/sefirah";

export default function RecentMessagesWidget() {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async () => getConversations(await getContactBook(), 12),
    [],
    { onError: () => {} },
  );

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Open Messages"
            icon={Icon.Message}
            onAction={() => launchCommand({ name: "messages", type: LaunchType.UserInitiated })}
          />
          <Action title="Open Sefirah" icon={Icon.Mobile} onAction={launchSefirah} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Sefirah not found" : "No messages"}
        subtitle={error ? "Install Sefirah and pair your phone" : "Texts synced from your phone show here"}
      />
      {(data ?? []).map((c) => (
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
                onAction={() =>
                  launchCommand({
                    name: "messages",
                    type: LaunchType.UserInitiated,
                    context: { conversationKey: c.key },
                  })
                }
              />
              <Action.CopyToClipboard title="Copy Last Message" content={c.lastMessage} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
