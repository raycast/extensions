import { Action, ActionPanel, Color, Icon, LaunchProps, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { Conversation, getContactBook, getConversations, getMessages, relativeTime } from "./lib/sefirah";
import { openSefirah } from "./lib/ui";

function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_{}[\]()#+\-.!|>])/g, "\\$1").replace(/\n/g, "  \n");
}

function Thread({ conversation }: { conversation: Conversation }) {
  const { data, isLoading } = useCachedPromise(getMessages, [conversation.key, 40]);
  const markdown = (data ?? [])
    .slice()
    .reverse()
    .map((m) => {
      const who = m.sent ? "**You**" : `**${escapeMarkdown(conversation.title)}**`;
      const when = m.at.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
      const body = escapeMarkdown(m.body) || "_attachment_";
      return `${who} · ${when}${m.hasAttachment && m.body ? " · 📎" : ""}\n\n${body}`;
    })
    .join("\n\n---\n\n");
  return <List.Item.Detail isLoading={isLoading} markdown={markdown || "_No messages synced_"} />;
}

export default function Messages(props: LaunchProps<{ launchContext?: { conversationKey?: string } }>) {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const { data, isLoading, revalidate } = useCachedPromise(async () => getConversations(await getContactBook(), 300));
  const items = (data ?? []).filter((c) => filter === "all" || c.unread);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Search conversations"
      selectedItemId={props.launchContext?.conversationKey}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" onChange={(v) => setFilter(v as "all" | "unread")}>
          <List.Dropdown.Item title="All" value="all" />
          <List.Dropdown.Item title="Unread" value="unread" />
        </List.Dropdown>
      }
    >
      <List.EmptyView icon={Icon.Message} title="No conversations" description="Texts synced by Sefirah show here." />
      {items.map((c) => (
        <List.Item
          key={c.key}
          id={c.key}
          title={c.title}
          keywords={[...c.addresses, c.lastMessage]}
          icon={c.unread ? { source: Icon.CircleFilled, tintColor: Color.Blue } : Icon.Message}
          accessories={[{ text: relativeTime(c.lastMessageAt), tooltip: c.lastMessageAt.toLocaleString() }]}
          detail={<Thread conversation={c} />}
          actions={
            <ActionPanel>
              <Action title="Reply in Sefirah" icon={Icon.Reply} onAction={openSefirah} />
              <Action.CopyToClipboard title="Copy Last Message" content={c.lastMessage} />
              {c.addresses[0] && (
                <Action.CopyToClipboard
                  title="Copy Phone Number"
                  content={c.addresses[0]}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              )}
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
