import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { getAvatarIcon, showFailureToast, useCachedPromise } from "@raycast/utils";
import { refreshMenuBar, reportReceiptErrors } from "../lib/launch";
import { existsSync } from "node:fs";
import { useEffect, useMemo, useRef, useState } from "react";
import { getConversations, getMessages, markRead, react, sendMessage, type Conversation, type Message } from "../api";
import { conversationPreview, messagePreview, QUICK_REACTIONS, snippet } from "../lib/format";
import { openInSignalDesktop } from "../lib/signal-desktop";
import { chatEntries, sentTimestamps, withoutDelivered, type Pending } from "../lib/pending.ts";
import { transcriptWindow, type TranscriptEntry } from "../lib/transcript";
import { BridgeErrorView } from "./BridgeErrorView";
import { useBackgroundSync } from "../lib/useBackgroundSync";
import { ComposeForm } from "./ComposeForm";

const PAGE_SIZE = 60;
const POLL_MS = 3000;
/** How long a chat must stay highlighted (its transcript visible) before it counts as read. */
const READ_DWELL_MS = 1500;
/** Messages offered in the "Reply to…" and "React to…" submenus. */
const PICKABLE_MESSAGES = 15;

type Filter = "all" | "unread" | "direct" | "group";

/** A chat to show even if it has no messages yet (e.g. opened from "Open in Signal Desktop"). */
export interface ChatSeed {
  id: string;
  name: string;
  type: "direct" | "group";
  number?: string | null;
}

function seedToConversation(s: ChatSeed): Conversation {
  return {
    id: s.id,
    type: s.type,
    peerUuid: null,
    peerNumber: s.number ?? null,
    groupId: null,
    name: s.name,
    number: s.number ?? null,
    username: null,
    lastMessageAt: 0,
    unread: 0,
    lastBody: null,
    lastOutgoing: null,
    lastAttachments: null,
    lastSticker: null,
    lastDeleted: null,
    lastAuthor: null,
  };
}

/**
 * Messages-app layout: chats on the left, the highlighted chat's transcript on the right, and the
 * search bar is the message input for the highlighted chat.
 */
export function ChatsView({
  initialSelectedId,
  seed,
  navigationTitle,
}: {
  initialSelectedId?: string;
  seed?: ChatSeed;
  /** Only when pushed: Raycast's guidelines keep a root command's title unchanged. */
  navigationTitle?: string;
}) {
  const { markReadOnOpen } = getPreferenceValues<Preferences>();
  const [filter, setFilter] = useState<Filter>("all");
  const [mode, setMode] = useState<"compose" | "search">("compose");
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | undefined>(initialSelectedId ?? seed?.id);
  const [replyTo, setReplyTo] = useState<Message>();
  /** Number of newest messages hidden below the transcript window (0 = showing the latest). */
  const [skip, setSkip] = useState(0);
  const [pending, setPending] = useState<Pending[]>([]);

  // ---- chats --------------------------------------------------------------------------------

  const {
    data: conversations,
    isLoading,
    error,
    revalidate: reloadConversations,
  } = useCachedPromise(() => getConversations(), [], { keepPreviousData: true });

  const chats = useMemo(() => {
    const list = conversations ?? [];
    return seed && !list.some((c) => c.id === seed.id) ? [seedToConversation(seed), ...list] : list;
  }, [conversations, seed]);

  const visibleChats = chats.filter((c) =>
    filter === "unread" ? c.unread > 0 || c.id === selectedId : filter === "all" ? true : c.type === filter,
  );
  const selected = chats.find((c) => c.id === selectedId) ?? visibleChats[0];

  // Raycast reports its own initial selection (the first row) before applying selectedItemId;
  // when we were asked to open a specific chat, ignore selection events until it is applied.
  const settled = useRef(!(initialSelectedId ?? seed?.id));
  useEffect(() => {
    const t = setTimeout(() => (settled.current = true), 1500);
    return () => clearTimeout(t);
  }, []);

  function onSelectionChange(id: string | null) {
    if (!id) return;
    if (!settled.current) {
      if (id === (initialSelectedId ?? seed?.id)) settled.current = true;
      return;
    }
    if (id === selectedId) return;
    setSelectedId(id);
    setSkip(0);
    setReplyTo(undefined);
  }

  // ---- messages of the highlighted chat ---------------------------------------------------------

  const limit = skip + PAGE_SIZE;
  const { data: messageData, revalidate: reloadMessages } = useCachedPromise(
    async (id: string, n: number) => ({ id, limit: n, messages: await getMessages(id, undefined, n) }),
    [selected?.id ?? "", limit],
    { execute: !!selected, keepPreviousData: true },
  );

  useEffect(() => {
    const t = setInterval(() => {
      reloadConversations();
      if (selected) reloadMessages();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [reloadConversations, reloadMessages, selected?.id]);

  // Pull new messages from Signal while the view is open (the polling above only re-reads the local store).
  const { isSyncing } = useBackgroundSync(() => {
    reloadConversations();
    if (selected) reloadMessages();
  });

  const loaded = !!selected && messageData?.id === selected.id;
  /** Newest first, as the store returns them. */
  const recent = loaded ? messageData.messages : [];
  const hasOlder = loaded && messageData.messages.length === messageData.limit;

  const sent = useMemo(() => sentTimestamps(recent), [recent]);
  useEffect(() => {
    setPending((list) => withoutDelivered(list, sent));
  }, [sent, pending]);

  const entries: TranscriptEntry[] = useMemo(
    () => (selected ? chatEntries(selected.id, recent, pending) : []),
    [recent, pending, selected?.id],
  );

  const focus = Math.max(0, entries.length - 1 - skip);
  const transcript = useMemo(() => transcriptWindow(entries, focus), [entries, focus]);

  function earlier() {
    if (transcript.start > 0) {
      setSkip(entries.length - transcript.start);
    } else if (hasOlder) {
      setSkip(entries.length);
    } else {
      showToast({ style: Toast.Style.Success, title: "Start of chat", message: "Older messages predate linking" });
    }
  }

  function later() {
    const windowSize = focus - transcript.start + 1;
    setSkip((s) => Math.max(0, s - windowSize));
  }

  // ---- mark read after the transcript has been visible for a moment ------------------------------

  useEffect(() => {
    if (!markReadOnOpen || !selected || selected.unread === 0 || mode !== "compose") return;
    const id = selected.id;
    const t = setTimeout(() => {
      markRead(id)
        .then((res) => {
          reloadConversations();
          refreshMenuBar();
          return reportReceiptErrors(res.errors);
        })
        .catch((err) => showFailureToast(err, { title: "Could not mark read" }));
    }, READ_DWELL_MS);
    return () => clearTimeout(t);
  }, [selected?.id, selected?.unread, markReadOnOpen, mode]);

  // ---- actions ------------------------------------------------------------------------------

  async function send(chat: Conversation, text: string, quote?: Message, retryKey?: string) {
    if (!text.trim()) return;
    const key = retryKey ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const entry: Pending = { key, conversationId: chat.id, body: text, quote, createdAt: Date.now(), state: "sending" };
    setPending((list) => [...list.filter((p) => p.key !== key), entry]);
    if (!retryKey) {
      setDraft("");
      setReplyTo(undefined);
    }
    setSkip(0);
    try {
      const res = await sendMessage({
        conversationId: chat.id,
        message: text,
        quote: quote ? { authorKey: quote.authorKey, timestamp: quote.sentAt, text: quote.body } : undefined,
      });
      setPending((list) => list.map((p) => (p.key === key ? { ...p, state: "sent", sentAt: res.timestamp } : p)));
      if (res.failed.length > 0) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Not delivered to everyone",
          message: res.failed.join("\n"),
        });
      }
      reloadMessages();
      reloadConversations();
    } catch (err) {
      const message = (err as Error).message;
      setPending((list) => list.map((p) => (p.key === key ? { ...p, state: "failed", error: message } : p)));
      setDraft((d) => (d ? d : text));
      await showFailureToast(err, { title: `Not sent to ${chat.name}` });
    }
  }

  async function sendReaction(chat: Conversation, m: Message, emoji: string, remove = false) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: remove ? "Removing reaction…" : `Reacting ${emoji}…`,
    });
    try {
      const res = await react(chat.id, m, emoji, remove);
      toast.style = res.failed.length ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = res.failed.length ? "Not delivered to everyone" : remove ? "Reaction removed" : `Reacted ${emoji}`;
      toast.message = res.failed.join("\n") || undefined;
      reloadMessages();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Reaction failed";
      toast.message = (err as Error).message;
    }
  }

  async function onMarkRead(chat: Conversation) {
    try {
      const res = await markRead(chat.id);
      reloadConversations();
      refreshMenuBar();
      await reportReceiptErrors(res.errors);
    } catch (err) {
      await showFailureToast(err, { title: "Could not mark read" });
    }
  }

  const hasDraft = mode === "compose" && draft.trim().length > 0;

  function chatActions(chat: Conversation) {
    const isSelected = chat.id === selected?.id;
    const pickable = isSelected ? recent.filter((m) => !m.deleted).slice(0, PICKABLE_MESSAGES) : [];
    const lastIncoming = isSelected ? recent.find((m) => !m.outgoing && !m.deleted) : undefined;
    const failed = pending.filter((p) => p.conversationId === chat.id && p.state === "failed");
    const files = pickable.flatMap((m) => m.attachments.filter((a) => a.path && existsSync(a.path)));
    const label = (m: Message) => `${m.authorName}: ${snippet(messagePreview(m), 50)}`;

    return (
      <ActionPanel>
        <ActionPanel.Section>
          {hasDraft && (
            <Action title={`Send to ${chat.name}`} icon={Icon.Envelope} onAction={() => send(chat, draft, replyTo)} />
          )}
          {/* Second action, so Raycast binds it to ⌘⏎. */}
          {hasDraft && !replyTo && lastIncoming && (
            <Action
              title="Send as Reply to Last Message"
              icon={Icon.QuoteBlock}
              onAction={() => send(chat, draft, lastIncoming)}
            />
          )}
          {!hasDraft && lastIncoming && (
            <Action title="Reply to Last Message" icon={Icon.Reply} onAction={() => setReplyTo(lastIncoming)} />
          )}
          {pickable.length > 0 && (
            <ActionPanel.Submenu
              title="Reply to…"
              icon={Icon.Reply}
              shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
            >
              {pickable.map((m) => (
                <Action key={m.id} title={label(m)} icon={Icon.SpeechBubble} onAction={() => setReplyTo(m)} />
              ))}
            </ActionPanel.Submenu>
          )}
          {replyTo && (
            <Action
              title="Cancel Reply"
              icon={Icon.XMarkCircle}
              shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
              onAction={() => setReplyTo(undefined)}
            />
          )}
          {pickable.length > 0 && (
            <ActionPanel.Submenu
              title="React to…"
              icon={Icon.Emoji}
              shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
            >
              {pickable.map((m) => {
                const mine = m.reactions.find((r) => r.author === "You");
                return (
                  <ActionPanel.Submenu key={m.id} title={label(m)} icon={Icon.SpeechBubble}>
                    {QUICK_REACTIONS.map(({ emoji, name }) => (
                      <Action key={emoji} title={name} icon={emoji} onAction={() => sendReaction(chat, m, emoji)} />
                    ))}
                    {mine && (
                      <Action
                        title={`Remove ${mine.emoji}`}
                        icon={Icon.XMarkCircle}
                        onAction={() => sendReaction(chat, m, mine.emoji, true)}
                      />
                    )}
                  </ActionPanel.Submenu>
                );
              })}
            </ActionPanel.Submenu>
          )}
          {failed.map((p) => (
            <Action
              key={p.key}
              title={`Retry "${snippet(p.body, 30)}"`}
              icon={Icon.ArrowClockwise}
              onAction={() => send(chat, p.body, p.quote, p.key)}
            />
          ))}
          {failed.length > 0 && (
            <Action
              title="Discard Unsent Messages"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={async () => {
                const confirmed = await confirmAlert({
                  title:
                    failed.length === 1 ? "Discard the unsent message?" : `Discard ${failed.length} unsent messages?`,
                  message: "Their text is deleted and can't be sent again.",
                  primaryAction: { title: "Discard", style: Alert.ActionStyle.Destructive },
                });
                if (confirmed) {
                  setPending((list) => list.filter((p) => !(p.conversationId === chat.id && p.state === "failed")));
                }
              }}
            />
          )}
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action
            title="Earlier Messages"
            icon={Icon.ArrowUp}
            shortcut={{ modifiers: ["cmd"], key: "u" }}
            onAction={earlier}
          />
          {skip > 0 && (
            <Action
              title="Newer Messages"
              icon={Icon.ArrowDown}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={later}
            />
          )}
          {skip > 0 && (
            <Action
              title="Jump to Latest"
              icon={Icon.ArrowDownCircle}
              shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
              onAction={() => setSkip(0)}
            />
          )}
          {chat.unread > 0 && (
            <Action
              title="Mark as Read"
              icon={Icon.CheckCircle}
              shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
              onAction={() => onMarkRead(chat)}
            />
          )}
          <Action.Push
            title="Compose in Form…"
            icon={Icon.Text}
            shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
            target={
              <ComposeForm
                conversation={{ id: chat.id, name: chat.name }}
                initialMessage={draft}
                quote={replyTo}
                popOnSent
                onSent={() => {
                  setDraft("");
                  setReplyTo(undefined);
                  setSkip(0);
                  reloadMessages();
                  reloadConversations();
                }}
              />
            }
          />
          {files.length > 0 && (
            <ActionPanel.Submenu
              title="Open Attachment…"
              icon={Icon.Paperclip}
              shortcut={Keyboard.Shortcut.Common.OpenWith}
            >
              {files.map((a, i) => (
                <Action.Open key={`${a.path}-${i}`} title={a.filename ?? a.contentType} target={a.path!} />
              ))}
            </ActionPanel.Submenu>
          )}
          <Action
            title="Open in Signal Desktop"
            icon={Icon.AppWindow}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={() => openInSignalDesktop(chat)}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action
            title={mode === "compose" ? "Search Chats" : "Back to Message Input"}
            icon={mode === "compose" ? Icon.MagnifyingGlass : Icon.Pencil}
            shortcut={{ modifiers: ["cmd"], key: "f" }}
            onAction={() => setMode((m) => (m === "compose" ? "search" : "compose"))}
          />
          <Action.Push
            title="New Message"
            icon={Icon.NewDocument}
            shortcut={Keyboard.Shortcut.Common.New}
            target={<ComposeForm popOnSent onSent={reloadConversations} />}
          />
          <Action
            title="Reload"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd", "opt"], key: "r" }}
            onAction={() => {
              reloadConversations();
              reloadMessages();
            }}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  // ---- rendering ----------------------------------------------------------------------------

  const placeholder =
    mode === "search"
      ? "Search chats…"
      : !selected
        ? "Select a chat…"
        : replyTo
          ? `Reply to ${replyTo.authorName}: “${snippet(messagePreview(replyTo))}”`
          : `Message ${selected.name}…`;

  function detailFor(chat: Conversation) {
    if (chat.id !== selected?.id || !loaded) return <List.Item.Detail isLoading markdown="" />;
    const markdown =
      entries.length === 0
        ? `_No messages with ${chat.name} since this Mac was linked._\n\nType a message above and press ⏎.`
        : transcript.markdown;
    return <List.Item.Detail markdown={markdown} />;
  }

  return (
    <List
      isLoading={isLoading || isSyncing}
      isShowingDetail={visibleChats.length > 0}
      navigationTitle={navigationTitle}
      filtering={mode === "search"}
      searchText={mode === "compose" ? draft : query}
      onSearchTextChange={mode === "compose" ? setDraft : setQuery}
      searchBarPlaceholder={placeholder}
      selectedItemId={selected?.id}
      onSelectionChange={onSelectionChange}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" onChange={(v) => setFilter(v as Filter)} storeValue>
          <List.Dropdown.Item title="All Chats" value="all" />
          <List.Dropdown.Item title="Unread" value="unread" />
          <List.Dropdown.Item title="People" value="direct" />
          <List.Dropdown.Item title="Groups" value="group" />
        </List.Dropdown>
      }
    >
      {error ? (
        <BridgeErrorView error={error} onRetry={reloadConversations} />
      ) : (
        <List.EmptyView
          icon={Icon.SpeechBubble}
          title={filter === "unread" ? "No unread chats" : "No chats yet"}
          description="Chats appear once messages arrive after linking this Mac. ⌘N writes a new message."
          actions={
            <ActionPanel>
              <Action.Push
                title="New Message"
                icon={Icon.NewDocument}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<ComposeForm popOnSent onSent={reloadConversations} />}
              />
            </ActionPanel>
          }
        />
      )}
      {visibleChats.map((c) => (
        <List.Item
          key={c.id}
          id={c.id}
          icon={
            c.type === "group"
              ? { source: Icon.TwoPeople, tintColor: Color.Blue }
              : c.name === "Note to Self"
                ? { source: Icon.Bookmark, tintColor: Color.Blue }
                : getAvatarIcon(c.name)
          }
          title={c.name}
          subtitle={c.lastMessageAt ? conversationPreview(c) : undefined}
          keywords={[c.number ?? "", c.username ?? ""].filter(Boolean)}
          accessories={c.unread > 0 ? [{ tag: { value: String(c.unread), color: Color.Blue }, tooltip: "Unread" }] : []}
          detail={detailFor(c)}
          actions={chatActions(c)}
        />
      ))}
    </List>
  );
}
