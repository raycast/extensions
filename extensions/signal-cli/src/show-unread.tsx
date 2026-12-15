import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { getAvatarIcon, showFailureToast, useCachedPromise } from "@raycast/utils";
import { refreshMenuBar, reportReceiptErrors } from "./lib/launch";
import { existsSync } from "node:fs";
import { useEffect, useMemo, useState } from "react";
import { getMessages, getUnread, markRead, react, sendMessage, type UnreadMessage } from "./api";
import { BridgeErrorView } from "./components/BridgeErrorView";
import { ChatsView } from "./components/ChatsView";
import { useBackgroundSync } from "./lib/useBackgroundSync";
import { messagePreview, QUICK_REACTIONS, snippet, timeLabel } from "./lib/format";
import { openInSignalDesktop } from "./lib/signal-desktop";
import { entryFromMessage, transcriptWindow } from "./lib/transcript";
import { groupByChat } from "./lib/unread.ts";

const POLL_MS = 5000;
/** Messages loaded before the selected one, so the detail pane shows what it is a reply to. */
const CONTEXT_MESSAGES = 20;

export default function Command() {
  const [draft, setDraft] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, isLoading, error, revalidate } = useCachedPromise(getUnread, [], { keepPreviousData: true });

  // One section per chat, chats with the newest message first; messages oldest first within a chat.
  const sections = useMemo(() => groupByChat(data ?? []), [data]);

  const selected = (data ?? []).find((m) => `m-${m.id}` === selectedId) ?? sections[0]?.[0];

  // Context for the detail pane: the selected message and what came before it in its chat.
  const { data: context, revalidate: reloadContext } = useCachedPromise(
    async (conversationId: string, sentAt: number) => ({
      key: `${conversationId}:${sentAt}`,
      messages: await getMessages(conversationId, sentAt + 1, CONTEXT_MESSAGES),
    }),
    [selected?.conversationId ?? "", selected?.sentAt ?? 0],
    { execute: !!selected, keepPreviousData: true },
  );

  // Re-read both the list and the selected message's context, so edits and reactions show up in the transcript.
  const reload = () => {
    revalidate();
    reloadContext();
  };
  const { isSyncing } = useBackgroundSync(reload);

  useEffect(() => {
    const t = setInterval(reload, POLL_MS);
    return () => clearInterval(t);
  }, [revalidate, reloadContext]);

  function chatName(m: UnreadMessage) {
    return m.conversation?.name ?? m.authorName;
  }

  function chatRef(m: UnreadMessage) {
    return { type: m.conversation?.type ?? "direct", number: m.conversation?.number, name: chatName(m) };
  }

  async function markChatRead(m: UnreadMessage, quiet = false) {
    try {
      const res = await markRead(m.conversationId);
      if (res.errors.length > 0) await reportReceiptErrors(res.errors);
      else if (!quiet) await showToast({ style: Toast.Style.Success, title: `Marked ${chatName(m)} as read` });
    } catch (err) {
      await showFailureToast(err, { title: "Could not mark read" });
    } finally {
      revalidate();
      refreshMenuBar();
    }
  }

  async function markAllRead() {
    const ids = [...new Set((data ?? []).map((m) => m.conversationId))];
    // One at a time: each call starts signal-cli, and the receipts are queued and sent together anyway.
    const failures: string[] = [];
    const receiptErrors: string[] = [];
    for (const id of ids) {
      try {
        receiptErrors.push(...(await markRead(id)).errors);
      } catch (err) {
        failures.push((err as Error).message);
      }
    }
    revalidate();
    refreshMenuBar();
    if (failures.length > 0) {
      await showFailureToast(new Error(failures.join("\n")), {
        title: `Could not mark ${failures.length} of ${ids.length} chats as read`,
      });
    } else if (receiptErrors.length > 0) {
      await reportReceiptErrors([...new Set(receiptErrors)]);
    } else {
      await showToast({ style: Toast.Style.Success, title: "All chats marked as read" });
    }
  }

  async function reply(m: UnreadMessage, quote: boolean) {
    const text = draft;
    if (!text.trim()) return;
    setDraft("");
    const toast = await showToast({ style: Toast.Style.Animated, title: `Replying to ${chatName(m)}…` });
    try {
      const res = await sendMessage({
        conversationId: m.conversationId,
        message: text,
        quote: quote ? { authorKey: m.authorKey, timestamp: m.sentAt, text: m.body } : undefined,
      });
      if (res.failed.length > 0) {
        toast.style = Toast.Style.Failure;
        toast.title = "Not delivered to everyone";
        toast.message = res.failed.join("\n");
      } else {
        toast.style = Toast.Style.Success;
        toast.title = `Replied to ${chatName(m)}`;
      }
      // Replying means you've read the chat.
      await markChatRead(m, true);
    } catch (err) {
      setDraft((d) => (d ? d : text));
      toast.style = Toast.Style.Failure;
      toast.title = "Reply not sent";
      toast.message = (err as Error).message;
    }
  }

  async function sendReaction(m: UnreadMessage, emoji: string) {
    try {
      const res = await react(m.conversationId, m, emoji);
      await showToast({
        style: res.failed.length ? Toast.Style.Failure : Toast.Style.Success,
        title: res.failed.length ? "Not delivered to everyone" : `Reacted ${emoji}`,
        message: res.failed.join("\n") || undefined,
      });
    } catch (err) {
      await showFailureToast(err, { title: "Reaction failed" });
    }
  }

  const hasDraft = draft.trim().length > 0;

  function actions(m: UnreadMessage) {
    const openConversation = (
      <Action.Push
        title="Open Conversation"
        icon={Icon.SpeechBubble}
        target={<ChatsView initialSelectedId={m.conversationId} navigationTitle="Conversations" />}
        onPop={() => {
          revalidate();
          refreshMenuBar();
        }}
      />
    );
    const file = m.attachments.find((a) => a.path && existsSync(a.path));
    return (
      <ActionPanel>
        <ActionPanel.Section>
          {/* ⏎ is the first action and ⌘⏎ the second: Raycast binds them that way. */}
          {hasDraft ? (
            <Action title="Send Reply" icon={Icon.Reply} onAction={() => reply(m, true)} />
          ) : (
            <Action title="Mark Chat as Read" icon={Icon.CheckCircle} onAction={() => markChatRead(m)} />
          )}
          {openConversation}
          {hasDraft && (
            <Action
              title="Send Without Quote"
              icon={Icon.Envelope}
              shortcut={{ modifiers: ["opt"], key: "enter" }}
              onAction={() => reply(m, false)}
            />
          )}
          <ActionPanel.Submenu title="React" icon={Icon.Emoji} shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}>
            {QUICK_REACTIONS.map(({ emoji, name }) => (
              <Action key={emoji} title={name} icon={emoji} onAction={() => sendReaction(m, emoji)} />
            ))}
          </ActionPanel.Submenu>
        </ActionPanel.Section>
        <ActionPanel.Section>
          {m.body && (
            <Action.CopyToClipboard title="Copy Text" content={m.body} shortcut={Keyboard.Shortcut.Common.Copy} />
          )}
          {file?.path && <Action.Open title="Open Attachment" target={file.path} />}
          <Action
            title="Open in Signal Desktop"
            icon={Icon.AppWindow}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={() => openInSignalDesktop(chatRef(m))}
          />
          <Action
            title="Mark All as Read"
            icon={Icon.CheckCircle}
            shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
            onAction={markAllRead}
          />
          <Action
            title="Reload"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd", "opt"], key: "r" }}
            onAction={revalidate}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  function detail(m: UnreadMessage) {
    if (!context || context.key !== `${m.conversationId}:${m.sentAt}`) {
      return <List.Item.Detail isLoading markdown="" />;
    }
    const chronological = [...context.messages].reverse();
    const bySentAt = new Map(chronological.map((x) => [x.sentAt, x]));
    const entries = chronological.map((x) => entryFromMessage(x, bySentAt));
    const header = `### ${chatName(m)}`;
    return <List.Item.Detail markdown={`${header}\n\n${transcriptWindow(entries, entries.length - 1).markdown}`} />;
  }

  return (
    <List
      isLoading={isLoading || isSyncing}
      isShowingDetail={(data?.length ?? 0) > 0}
      filtering={false}
      searchText={draft}
      onSearchTextChange={setDraft}
      searchBarPlaceholder={
        selected
          ? `Reply to ${selected.conversation?.type === "group" ? `${selected.authorName} in ${chatName(selected)}` : chatName(selected)}: “${snippet(messagePreview(selected))}”`
          : "No unread messages"
      }
      onSelectionChange={setSelectedId}
    >
      {error ? (
        <BridgeErrorView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          title="No unread messages"
          actions={
            <ActionPanel>
              <Action.Push
                title="Open Conversations"
                icon={Icon.SpeechBubble}
                target={<ChatsView navigationTitle="Conversations" />}
              />
            </ActionPanel>
          }
        />
      )}
      {sections.map((messages) => {
        const first = messages[0];
        return (
          <List.Section key={first.conversationId} title={chatName(first)} subtitle={String(messages.length)}>
            {messages.map((m) => (
              <List.Item
                key={m.id}
                id={`m-${m.id}`}
                icon={{ value: getAvatarIcon(m.authorName), tooltip: m.authorName }}
                title={messagePreview(m) || " "}
                keywords={[m.authorName, chatName(m)]}
                accessories={[{ text: timeLabel(m.sentAt), tooltip: new Date(m.sentAt).toLocaleString() }]}
                detail={detail(m)}
                actions={actions(m)}
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}
