import {
  Action,
  ActionPanel,
  closeMainWindow,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  LocalStorage,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { Conversation, getConversations, normalizeInstanceUrl, sendMessage } from "./nextcloud";

type FormValues = {
  conversation: string;
  message: string;
};

function conversationIcon(type: number): { source: Icon; tintColor?: string } {
  switch (type) {
    case 1:
      return { source: Icon.Person };
    case 2:
    case 3:
      return { source: Icon.TwoPeople };
    default:
      return { source: Icon.SpeechBubble };
  }
}

function conversationItems(conversations: Conversation[]) {
  const counts = new Map<string, number>();
  for (const { displayName } of conversations) {
    counts.set(displayName, (counts.get(displayName) ?? 0) + 1);
  }

  return conversations.map(({ token, type, name, displayName, isFavorite }) => {
    const identifier = type === 1 && name ? `@${name}` : token;
    const label = counts.get(displayName) === 1 ? displayName : `${displayName} (${identifier})`;
    return (
      <Form.Dropdown.Item
        key={token}
        value={token}
        title={`${isFavorite ? "★ " : ""}${label}`}
        icon={conversationIcon(type)}
      />
    );
  });
}

export default function SendMessageCommand() {
  const preferences = getPreferenceValues<Preferences.SendMessage>();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedToken, setSelectedToken] = useState<string>();
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();
  const activeLoad = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const draftRevision = useRef(0);
  const items = useMemo(() => conversationItems(conversations), [conversations]);

  function lastConversationKey() {
    const instance = normalizeInstanceUrl(preferences.instanceUrl);
    return `last-conversation:${JSON.stringify([instance, preferences.username])}`;
  }

  async function loadConversations() {
    activeLoad.current?.abort();
    const controller = new AbortController();
    activeLoad.current = controller;
    const { signal } = controller;
    setIsLoading(true);
    setLoadError(undefined);

    try {
      const previous =
        selectedToken === undefined
          ? LocalStorage.getItem<string>(lastConversationKey()).catch(() => undefined)
          : undefined;
      const [rooms, previousToken] = await Promise.all([getConversations(preferences, signal), previous]);
      if (signal.aborted) return;

      setConversations(rooms);
      setSelectedToken((current) => {
        const token = current ?? previousToken;
        // Never redirect an existing draft to a different recipient on refresh.
        return rooms.some((room) => room.token === token) ? token : "";
      });
    } catch (error) {
      if (signal.aborted) return;
      setLoadError(error instanceof Error ? error.message : "Couldn’t load conversations.");
      setConversations([]);
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadConversations();
    return () => activeLoad.current?.abort();
  }, []);

  const selectedConversation = useMemo(
    () => conversations.find((conversation) => conversation.token === selectedToken),
    [conversations, selectedToken],
  );

  async function handleSubmit(values: FormValues) {
    if (sending.current) return;
    const text = values.message.trim();
    if (!values.conversation || values.conversation !== selectedConversation?.token) {
      await showToast({ style: Toast.Style.Failure, title: "Choose a conversation" });
      return;
    }
    if (!text) {
      await showToast({ style: Toast.Style.Failure, title: "Write a message first" });
      return;
    }

    sending.current = true;
    const submittedRevision = draftRevision.current;
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending message…" });
      try {
        await sendMessage(preferences, values.conversation, text);
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn’t send message";
        toast.message = error instanceof Error ? error.message : "Couldn’t contact Nextcloud.";
        return;
      }

      toast.style = Toast.Style.Success;
      toast.title = "Message sent";
      toast.message = selectedConversation.displayName;
      await LocalStorage.setItem(lastConversationKey(), values.conversation).catch(() => {
        toast.message = "Raycast couldn’t remember the recipient.";
      });

      if (draftRevision.current !== submittedRevision) return;
      setMessage("");
      await closeMainWindow({ clearRootSearch: true }).catch(() => {
        toast.message = "Press Escape to close Raycast.";
      });
    } finally {
      sending.current = false;
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Message" icon={Icon.Message} onSubmit={handleSubmit} />
          <Action
            title="Refresh Conversations"
            icon={Icon.ArrowClockwise}
            onAction={loadConversations}
            shortcut={Keyboard.Shortcut.Common.Refresh}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="conversation"
        title="To"
        placeholder={isLoading ? "Loading conversations…" : "Choose a user or room"}
        value={selectedToken ?? ""}
        onChange={(token) => {
          draftRevision.current++;
          setSelectedToken(token);
        }}
        error={loadError}
      >
        {!selectedToken && <Form.Dropdown.Item value="" title="Choose a user or room" />}
        {items}
      </Form.Dropdown>
      {loadError ? (
        <Form.Description title="Connection Error" text={`${loadError} Press ⌘R to try again.`} />
      ) : conversations.length === 0 && !isLoading ? (
        <Form.Description
          title="Conversations"
          text="No writable Nextcloud Talk conversations were found for this account."
        />
      ) : null}
      <Form.TextArea
        id="message"
        title="Message"
        placeholder="Type a message"
        value={message}
        onChange={(text) => {
          draftRevision.current++;
          setMessage(text);
        }}
        enableMarkdown={false}
        autoFocus
      />
      {selectedConversation?.description ? (
        <Form.Description title="About" text={selectedConversation.description} />
      ) : null}
    </Form>
  );
}
