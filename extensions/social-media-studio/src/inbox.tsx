import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  APP_URL,
  Conversation,
  listConversations,
  listLatestMessages,
  listSavedReplies,
  Message,
  platformLabel,
  replyToConversation,
  updateConversation,
} from "./api";
import { fillSavedReply, firstLine, openVariable, plainMarkdown } from "./format";

const KINDS = { message: "Message", comment: "Comment", mention: "Mention", share: "Share" };

/** Comments, mentions and shares have a page of their own in the app. */
const urlOf = ({ id, threadType }: Conversation) =>
  `${APP_URL}/${threadType === "message" ? "inbox" : "comments"}?conversation=${encodeURIComponent(id)}`;

const nameOf = ({ senderName, pageName }: Conversation) => senderName || pageName || "Unknown sender";

function Reply({ conversation, onSent }: { conversation: Conversation; onSent: () => void }) {
  const { pop } = useNavigation();
  const sending = useRef(false);
  const { data: savedReplies } = usePromise(listSavedReplies, [], {
    failureToastOptions: { title: "Could not load your saved replies" },
  });
  const { handleSubmit, itemProps, setValue } = useForm<{ message: string }>({
    async onSubmit({ message }) {
      if (sending.current) return;
      sending.current = true;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending reply" });
      try {
        await replyToConversation(conversation.id, message);
        toast.style = Toast.Style.Success;
        toast.title = "Reply sent";
        toast.message = nameOf(conversation);
        onSent();
        pop();
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, {
          title:
            error instanceof TypeError
              ? "No answer came. Look at the conversation before you send it again"
              : "The reply was not sent",
        });
      } finally {
        sending.current = false;
      }
    },
    validation: {
      message: (value) => {
        if (!value?.trim()) return "Write a reply";
        const variable = openVariable(value);
        return variable ? `Replace ${variable} first` : undefined;
      },
    },
  });
  return (
    <Form
      navigationTitle={`Reply to ${nameOf(conversation)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Reply" icon={Icon.Reply} onSubmit={handleSubmit} />
          <Action.OpenInBrowser url={urlOf(conversation)} />
        </ActionPanel>
      }
    >
      {conversation.threadType === "message" ? null : (
        <Form.Description text="This is a comment: everyone who sees the post can read your reply." />
      )}
      <Form.TextArea title="Reply" placeholder="Write a reply" {...itemProps.message} />
      {savedReplies?.length ? (
        <Form.Dropdown
          id="savedReply"
          title="Saved Reply"
          info="Fills in the text of the reply. You can change it before you send it. Its pictures are not sent."
          onChange={(id) => {
            const reply = savedReplies.find((item) => item.id === id);
            if (!reply?.text) return;
            setValue(
              "message",
              fillSavedReply(reply.text, {
                contact: conversation.senderName,
                account: conversation.pageName,
                platform: platformLabel(conversation.platform),
              }),
            );
          }}
        >
          <Form.Dropdown.Item value="" title="None" />
          {savedReplies.map((reply) => (
            <Form.Dropdown.Item key={reply.id} value={reply.id} title={reply.name || firstLine(reply.text, 60)} />
          ))}
        </Form.Dropdown>
      ) : null}
    </Form>
  );
}

function messageMarkdown(message: Message, conversation: Conversation): string {
  const sender = message.direction === "outgoing" ? "You" : message.senderName || nameOf(conversation);
  const time = new Date(message.timestamp).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const files = (message.attachments ?? []).map((file) => `[${file?.type || "file"}]`).join(" ");
  const text = message.deleted ? "(deleted)" : [message.message, files].filter(Boolean).join("\n") || "(no text)";
  return `**${plainMarkdown(sender)}**  \n${plainMarkdown(text)}  \n*${plainMarkdown(time)}*`;
}

function ConversationView({ conversation, onChanged }: { conversation: Conversation; onChanged: () => void }) {
  const { data, isLoading, error, revalidate } = usePromise(listLatestMessages, [conversation.id], {
    failureToastOptions: { title: "Could not load the messages" },
  });
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={nameOf(conversation)}
      markdown={
        error
          ? plainMarkdown(`The messages could not be loaded: ${error.message}`)
          : data
            ? data.map((message) => messageMarkdown(message, conversation)).join("\n\n---\n\n") || "No messages"
            : ""
      }
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Order" text="Newest first" />
          <Detail.Metadata.Label title="Network" text={platformLabel(conversation.platform)} />
          <Detail.Metadata.Label title="Type" text={KINDS[conversation.threadType] ?? conversation.threadType} />
          {conversation.pageName ? <Detail.Metadata.Label title="Your account" text={conversation.pageName} /> : null}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.Push
            title="Reply"
            icon={Icon.Reply}
            target={
              <Reply
                conversation={conversation}
                onSent={() => {
                  revalidate();
                  onChanged();
                }}
              />
            }
          />
          <Action.OpenInBrowser url={urlOf(conversation)} />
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
}

export default function Command() {
  const [filter, setFilter] = useState("unread");
  const { data, isLoading, error, pagination, revalidate } = usePromise(
    (filter: string) =>
      async ({ page }: { page: number }) => {
        const result = await listConversations(filter === "unread", page + 1);
        return { data: result.data ?? [], hasMore: result.meta?.hasNextPage ?? false };
      },
    [filter],
    { failureToastOptions: { title: "Could not load the inbox" } },
  );

  async function change(conversation: Conversation, done: string, changes: Parameters<typeof updateConversation>[1]) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving" });
    try {
      await updateConversation(conversation.id, changes);
      toast.style = Toast.Style.Success;
      toast.title = done;
      revalidate();
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "Could not change the conversation" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder="Search the loaded conversations"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" storeValue onChange={setFilter}>
          <List.Dropdown.Item title="Unread" value="unread" />
          <List.Dropdown.Item title="All" value="all" />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load the inbox"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Tray}
          title={filter === "unread" ? "Nothing unread" : "No conversations"}
          description="Turn on the Inbox or Comments switch of an account in the app to get its messages here."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={`${APP_URL}/inbox`} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      )}
      {(error ? [] : (data ?? [])).map((conversation) => (
        <List.Item
          key={conversation.id}
          icon={
            conversation.isSeen
              ? { source: Icon.Circle, tintColor: Color.SecondaryText }
              : { source: Icon.CircleFilled, tintColor: Color.Blue }
          }
          title={nameOf(conversation)}
          subtitle={firstLine(conversation.lastMessage)}
          keywords={[platformLabel(conversation.platform), ...(conversation.lastMessage ?? "").split(/\s+/)]}
          accessories={[
            ...(conversation.threadStatus === "resolved" ? [{ tag: "Resolved" }] : []),
            { tag: KINDS[conversation.threadType] ?? conversation.threadType },
            { text: platformLabel(conversation.platform) },
            { date: new Date(conversation.lastMessageAt ?? conversation.updatedAt) },
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Open Conversation"
                icon={Icon.Message}
                target={<ConversationView conversation={conversation} onChanged={revalidate} />}
              />
              <Action.Push
                title="Reply"
                icon={Icon.Reply}
                target={<Reply conversation={conversation} onSent={revalidate} />}
              />
              {conversation.threadStatus === "resolved" ? (
                <Action
                  title="Reopen"
                  icon={Icon.Undo}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                  onAction={() => change(conversation, "Conversation reopened", { threadStatus: "unresolved" })}
                />
              ) : (
                <Action
                  title="Resolve"
                  icon={Icon.CheckCircle}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                  onAction={() =>
                    change(conversation, "Conversation resolved", { threadStatus: "resolved", isSeen: true })
                  }
                />
              )}
              <Action
                title={conversation.isSeen ? "Mark as Unread" : "Mark as Read"}
                icon={conversation.isSeen ? Icon.CircleFilled : Icon.Circle}
                shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
                onAction={() =>
                  change(conversation, conversation.isSeen ? "Marked as unread" : "Marked as read", {
                    isSeen: !conversation.isSeen,
                  })
                }
              />
              <Action.OpenInBrowser url={urlOf(conversation)} shortcut={Keyboard.Shortcut.Common.Open} />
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
