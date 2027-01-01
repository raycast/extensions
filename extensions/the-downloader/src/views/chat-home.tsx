import { useEffect, useMemo, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  BrowserExtension,
  Clipboard,
  Color,
  Icon,
  Image,
  Keyboard,
  List,
  confirmAlert,
  getPreferenceValues,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { EnginePreference, engineSettings } from "../lib/ai-engines.js";
import { StoredChat, deleteAllChats, deleteChat, loadChats } from "../lib/chat-store.js";
import { isEarlierPostChat, linkKindOf, visibleChats } from "../lib/link-loader.js";
import { LinkKind } from "../lib/link-context.js";
import { escapeMarkdown, plural, withoutImages } from "../lib/format.js";
import { hostOf, safeImageUrl } from "../lib/kinds.js";
import { isValidUrl, normalizeUrl } from "../utils.js";
import { EngineNotice, useEngineStatus } from "./engine-notice.js";
import { LinkChat } from "./link-chat.js";

type Candidate = { url: string; title: string; icon: Icon };

const SUMMARIZE = {
  video: "Summarize the video: a two-sentence overview, then the key points with timestamps.",
  text: "Summarize this: a two-sentence overview, then the key points.",
};

const KIND_ICONS: Record<LinkKind, Icon> = { video: Icon.Video, post: Icon.Image, page: Icon.Document };

function chatIcon(chat: StoredChat): Image.ImageLike {
  const kindIcon = KIND_ICONS[chat.kind ?? "video"];
  const thumb = safeImageUrl(chat.thumbnail);
  return thumb
    ? { source: thumb, mask: Image.Mask.RoundedRectangle, fallback: kindIcon }
    : { source: kindIcon, tintColor: Color.Purple };
}

function chatMarkdown(chat: StoredChat): string {
  const thumb = safeImageUrl(chat.thumbnail);
  const recent = chat.turns
    .slice(-3)
    .map(
      (t) =>
        `**${escapeMarkdown(t.question.replace(/\n/g, " "))}**\n\n${withoutImages(t.answer.length > 400 ? `${t.answer.slice(0, 400)}…` : t.answer)}`,
    );
  return [
    thumb ? `![Thumbnail](${thumb})` : "",
    `## ${escapeMarkdown(chat.title)}`,
    escapeMarkdown([chat.channel, hostOf(chat.url)].filter(Boolean).join(" · ")),
    ...recent,
  ]
    .filter(Boolean)
    .join("\n\n");
}

async function removeChat(chat: StoredChat, onDeleted: (remaining: StoredChat[]) => void) {
  if (
    await confirmAlert({
      title: "Delete this chat?",
      message: `This permanently deletes all questions and answers in “${chat.title}”.`,
      icon: Icon.Trash,
      primaryAction: { title: "Delete Chat", style: Alert.ActionStyle.Destructive },
    })
  ) {
    try {
      onDeleted(await deleteChat(chat.key));
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't delete the chat" });
    }
  }
}

function EarlierPostChats({ items }: { items: StoredChat[] }) {
  const [chats, setChats] = useState(items);
  const updateArchive = (remaining: StoredChat[]) => setChats(remaining.filter(isEarlierPostChat));
  return (
    <List navigationTitle="Earlier Post Chats" isShowingDetail={chats.length > 0}>
      <List.EmptyView title="No Earlier Post Chats" />
      {chats.map((chat) => {
        const text = chat.turns.map((turn) => `${turn.question}\n\n${turn.answer}`).join("\n\n");
        const markdown = chat.turns
          .map(
            (turn) =>
              `**Question**\n\n${escapeMarkdown(turn.question)}\n\n**Answer**\n\n${escapeMarkdown(turn.answer)}`,
          )
          .join("\n\n---\n\n");
        return (
          <List.Item
            key={chat.key}
            title={chat.title}
            icon={Icon.SpeechBubble}
            accessories={[{ date: new Date(chat.updatedAt) }]}
            detail={<List.Item.Detail markdown={markdown} />}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Conversation" content={text} />
                <Action
                  title="Delete Chat"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => removeChat(chat, updateArchive)}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

/**
 * The start screen of Chat About Link: paste a link (or take one from the
 * clipboard or the browser), or pick up a previous conversation.
 */
export function ChatHome({ initialText = "" }: { initialText?: string }) {
  const [searchText, setSearchText] = useState(initialText);
  // A pasted link must take ↵ — otherwise the recent chat that was selected keeps it.
  const [selectedId, setSelectedId] = useState<string>();
  const [saved, setSaved] = useState<StoredChat[]>();
  const chats = useMemo(() => saved && visibleChats(saved), [saved]);
  const earlier = useMemo(() => saved?.filter(isEarlierPostChat) ?? [], [saved]);
  const [found, setFound] = useState<Candidate[]>([]);
  const prefs = useMemo(() => getPreferenceValues<Preferences.ChatLink>(), []);
  const settings = useMemo(() => engineSettings(prefs), [prefs]);
  // Tell about an engine that isn't ready before a link is pasted, not after the first question.
  const engine = useEngineStatus((prefs.aiEngine as EnginePreference) || "auto", settings);

  useEffect(() => {
    refresh();
    (async () => {
      const candidates: Candidate[] = [];
      // Same opt-ins as the Download command.
      const { autoLoadUrlFromClipboard, enableBrowserExtensionSupport } = getPreferenceValues<ExtensionPreferences>();
      // A clipboard that can't be read must not lose the browser tab below.
      const copied = autoLoadUrlFromClipboard ? (await Clipboard.readText().catch(() => undefined))?.trim() : undefined;
      if (copied && isValidUrl(copied)) {
        candidates.push({ url: normalizeUrl(copied), title: "Copied Link", icon: Icon.Clipboard });
      }
      if (enableBrowserExtensionSupport) {
        try {
          const tab = (await BrowserExtension.getTabs()).find((t) => t.active);
          if (tab?.url && isValidUrl(tab.url) && tab.url !== copied) {
            candidates.push({ url: tab.url, title: tab.title || "Current Browser Tab", icon: Icon.Globe });
          }
        } catch {
          /* no browser extension */
        }
      }
      setFound(candidates);
    })();
  }, []);

  const typed = searchText.trim();
  const showArchive = earlier.length > 0 || (!!saved?.length && !chats?.length);
  const typedUrl = isValidUrl(typed) ? normalizeUrl(typed) : undefined;
  const starts = [
    ...(typedUrl ? [{ url: typedUrl, title: "Pasted Link", icon: Icon.Link }] : []),
    ...found.filter((c) => c.url !== typedUrl),
  ];
  const shown = useMemo(() => {
    if (!chats) return [];
    if (!typed || typedUrl) return chats;
    const q = typed.toLowerCase();
    return chats.filter((c) => `${c.title} ${c.channel ?? ""}`.toLowerCase().includes(q));
  }, [chats, typed, typedUrl]);

  // Coming back from a chat: it may be new, or have new answers.
  const refresh = () => void loadChats().then(setSaved);

  async function removeAll() {
    if (
      await confirmAlert({
        title: "Delete all chats?",
        message:
          "This removes all saved conversations, including earlier chats and chats from other browser profiles. Downloads are not affected.",
        icon: Icon.Trash,
        primaryAction: { title: "Delete All", style: Alert.ActionStyle.Destructive },
      })
    ) {
      try {
        setSaved(await deleteAllChats());
      } catch (error) {
        await showFailureToast(error, { title: "Couldn't delete every chat" });
      }
    }
  }

  const deleteAllAction = (
    <Action
      title="Delete All Chats"
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      shortcut={Keyboard.Shortcut.Common.RemoveAll}
      onAction={removeAll}
    />
  );

  return (
    <List
      isLoading={chats === undefined}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={(text) => {
        setSearchText(text);
        if (isValidUrl(text.trim())) setSelectedId(`start-${normalizeUrl(text.trim())}`);
      }}
      selectedItemId={selectedId}
      onSelectionChange={(id) => setSelectedId(id ?? undefined)}
      searchBarPlaceholder="Paste a link, or search your chats…"
      isShowingDetail={
        showArchive || shown.length > 0 || starts.length > 0 || (!!engine.status && !engine.status.ready)
      }
    >
      <List.EmptyView
        icon={{ source: Icon.SpeechBubbleActive, tintColor: Color.Purple }}
        title={typed && !typedUrl ? "No matching chats" : "Paste a link to start"}
        description="A video (YouTube, TikTok, X…), a post (Instagram, Reddit…) or any article. Its details and text — the transcript, caption or article — are loaded for you to ask about."
      />
      {starts.length > 0 && (
        <List.Section title="Start a Chat">
          {starts.map((c) => (
            <List.Item
              key={c.url}
              id={`start-${c.url}`}
              title={c.title}
              subtitle={hostOf(c.url)}
              icon={{ source: c.icon, tintColor: Color.Purple }}
              detail={
                <List.Item.Detail
                  markdown={`## Chat about this link\n\n\`${c.url.replace(/`/g, "")}\`\n\nPress **↵** to load its details and text (a video's transcript, a post's caption or an article), then ask anything.`}
                />
              }
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Start Chat"
                    icon={Icon.SpeechBubbleActive}
                    target={<LinkChat url={c.url} />}
                    onPop={refresh}
                  />
                  <Action.Push
                    title="Summarize"
                    icon={Icon.Text}
                    target={
                      <LinkChat
                        url={c.url}
                        initialQuestion={SUMMARIZE[linkKindOf(c.url) === "video" ? "video" : "text"]}
                      />
                    }
                    onPop={refresh}
                  />
                  <Action.OpenInBrowser title="Open Link" url={c.url} shortcut={Keyboard.Shortcut.Common.Open} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {/* After Start a Chat, so ↵ on a pasted link starts the chat rather than a fix. */}
      <EngineNotice status={engine.status} statuses={engine.statuses} onRetry={engine.recheck} />
      {shown.length > 0 && (
        <List.Section title="Recent Chats" subtitle={String(shown.length)}>
          {shown.map((chat) => (
            <List.Item
              key={chat.key}
              id={chat.key}
              title={chat.title}
              icon={chatIcon(chat)}
              accessories={[
                {
                  text: String(chat.turns.length),
                  icon: Icon.SpeechBubble,
                  tooltip: plural(chat.turns.length, "question"),
                },
                { date: new Date(chat.updatedAt), tooltip: "Last asked" },
              ]}
              detail={<List.Item.Detail markdown={chatMarkdown(chat)} />}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Continue Chat"
                    icon={Icon.SpeechBubbleActive}
                    target={<LinkChat url={chat.url} />}
                    onPop={refresh}
                  />
                  <Action.OpenInBrowser title="Open Link" url={chat.url} shortcut={Keyboard.Shortcut.Common.Open} />
                  <Action.CopyToClipboard
                    title="Copy Link"
                    content={chat.url}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <ActionPanel.Section>
                    <Action
                      title="Delete Chat"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => removeChat(chat, setSaved)}
                    />
                    {deleteAllAction}
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {showArchive && (
        <List.Section title="Saved Chats">
          <List.Item
            id="saved-chats"
            title={earlier.length ? "Earlier Post Chats" : "Manage Saved Chats"}
            icon={Icon.Clock}
            detail={
              <List.Item.Detail
                markdown={
                  earlier.length
                    ? "Read conversations saved before browser profiles were separated. They won't be used in new chats."
                    : "Switch to the original browser profile to see its chats, or delete all saved chats across profiles."
                }
              />
            }
            actions={
              <ActionPanel>
                {earlier.length > 0 && (
                  <Action.Push
                    title="View Earlier Post Chats"
                    target={<EarlierPostChats items={earlier} />}
                    onPop={refresh}
                  />
                )}
                {deleteAllAction}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
    </List>
  );
}
