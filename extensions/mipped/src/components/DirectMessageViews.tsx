import { useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm, usePromise } from "@raycast/utils";
import { mippedClient } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import { useScopedRequestState, useSessionVersion } from "../lib/hooks";
import {
  escapeMarkdownText,
  formatDisplayDate,
  modShortcut,
  sanitizeMarkdownForRaycast,
  truncateText,
} from "../lib/markdown";
import type { DirectMessagePost, DirectMessageThread } from "../lib/types";
import { ExtensionActionSection } from "./CommonActions";
import { JumpToPageForm } from "./ThreadForms";

interface StartDirectMessageFormProps {
  initialRecipient?: string;
  onCreated?: () => void;
}

export function StartDirectMessageForm({ initialRecipient = "", onCreated }: StartDirectMessageFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<{
    recipients: string;
    title: string;
    message: string;
  }>({
    initialValues: {
      recipients: initialRecipient,
      title: "",
      message: "",
    },
    validation: {
      recipients: FormValidation.Required,
      title: FormValidation.Required,
      message: FormValidation.Required,
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);

      try {
        const recipients = values.recipients
          .split(",")
          .map((r) => r.trim())
          .filter(Boolean);
        const toast = await showToast({ style: Toast.Style.Animated, title: "Sending Direct Message..." });
        await mippedClient.startDirectMessage(recipients, values.title.trim(), values.message.trim());
        toast.style = Toast.Style.Success;
        toast.title = "Direct Message Sent";
        toast.message = values.title.trim();
        onCreated?.();
        pop();
      } catch (err) {
        const desc = getErrorDescription(err);
        await showFailureToast(err, { title: desc.title });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="New Direct Message"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Direct Message" icon={Icon.Envelope} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="recipients"
        title="Recipients"
        placeholder="Comma-separated Mipped usernames"
        value={itemProps.recipients.value}
        error={itemProps.recipients.error}
        onChange={itemProps.recipients.onChange}
        onBlur={itemProps.recipients.onBlur}
      />
      <Form.TextField
        id="title"
        title="Subject"
        placeholder="Conversation subject"
        value={itemProps.title.value}
        error={itemProps.title.error}
        onChange={itemProps.title.onChange}
        onBlur={itemProps.title.onBlur}
      />
      <Form.TextArea
        id="message"
        title="Message"
        placeholder="Write your direct message..."
        value={itemProps.message.value}
        error={itemProps.message.error}
        onChange={itemProps.message.onChange}
        onBlur={itemProps.message.onBlur}
      />
    </Form>
  );
}

interface DirectMessageReplyFormProps {
  conversationRef: string | number;
  conversationTitle: string;
  onReplied?: () => void;
}

export function DirectMessageReplyForm({ conversationRef, conversationTitle, onReplied }: DirectMessageReplyFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<{ message: string }>({
    initialValues: { message: "" },
    validation: { message: FormValidation.Required },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);

      try {
        const toast = await showToast({ style: Toast.Style.Animated, title: "Sending Reply..." });
        await mippedClient.replyDirectMessage(conversationRef, values.message.trim());
        toast.style = Toast.Style.Success;
        toast.title = "Reply Sent";
        onReplied?.();
        pop();
      } catch (err) {
        const desc = getErrorDescription(err);
        await showFailureToast(err, { title: desc.title });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Reply to Direct Message"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Reply" icon={Icon.Envelope} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Conversation" text={conversationTitle} />
      <Form.TextArea
        id="message"
        title="Message"
        placeholder="Write your reply..."
        value={itemProps.message.value}
        error={itemProps.message.error}
        onChange={itemProps.message.onChange}
        onBlur={itemProps.message.onBlur}
      />
    </Form>
  );
}

function DirectMessageDetailView({
  message,
  conversationTitle,
  conversationUrl,
}: {
  message: DirectMessagePost;
  conversationTitle: string;
  conversationUrl: string;
}) {
  const markdown = sanitizeMarkdownForRaycast(
    [
      `## ${escapeMarkdownText(message.author)}`,
      message.created_at ? `*${escapeMarkdownText(formatDisplayDate(message.created_at))}*` : "",
      message.text || "_Empty message._",
    ]
      .filter(Boolean)
      .join("\n\n"),
  );

  return (
    <Detail
      navigationTitle={truncateText(conversationTitle, 52).text}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="From" text={message.author} />
          {message.created_at && <Detail.Metadata.Label title="Date" text={formatDisplayDate(message.created_at)} />}
          {message.message_id > 0 && <Detail.Metadata.Label title="Message ID" text={String(message.message_id)} />}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Conversation in Browser" url={conversationUrl} />
          <Action.CopyToClipboard
            title="Copy Message Text"
            content={message.text}
            concealed
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard title="Copy Conversation URL" content={conversationUrl} concealed />
        </ActionPanel>
      }
    />
  );
}

interface DirectMessageReaderViewProps {
  conversationRef: string | number;
  titleHint?: string;
  onChanged?: () => void;
}

export function DirectMessageReaderView({ conversationRef, titleHint, onChanged }: DirectMessageReaderViewProps) {
  const { pop } = useNavigation();
  const [page, setPage] = useState<number | "latest">("latest");
  const sessionVersion = useSessionVersion();
  const abortable = useRef<AbortController | undefined>(undefined);

  const requestKey = `${String(conversationRef)}|${String(page)}|${sessionVersion}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (
      ref: string | number,
      pg: number | "latest",
      ver: number,
    ): Promise<{ key: string; thread: DirectMessageThread }> => {
      const key = `${String(ref)}|${String(pg)}|${ver}`;
      activeFetchKeyRef.current = key;
      const thread = await mippedClient.readDirectMessage(ref, {
        ...(pg === "latest" ? { latest: true } : { page: pg }),
        signal: abortable.current?.signal,
      });
      return { key, thread };
    },
    [conversationRef, page, sessionVersion],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Direct Message",
      },
    },
  );

  const activeData = data?.key === requestKey ? data : undefined;
  const { activeError, isKeyLoading } = useScopedRequestState(
    requestKey,
    activeFetchKeyRef,
    data?.key,
    error,
    isLoading,
  );
  const thread = activeData?.thread;
  const messages = thread?.messages ?? [];
  const currentPage = thread?.current_page ?? (typeof page === "number" ? page : 1);
  const totalPages = thread?.total_pages ?? 1;
  const effectiveLoading = isKeyLoading(true);
  const title = thread?.title || titleHint || "Direct Message";

  async function handleLeaveConversation() {
    const confirmed = await confirmAlert({
      title: "Leave Direct Message Conversation?",
      message: `Leave "${title}"? You will no longer see it in your inbox.`,
      primaryAction: {
        title: "Leave Conversation",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Leaving Conversation..." });
      await mippedClient.leaveDirectMessage(thread?.conversation_id || conversationRef);
      toast.style = Toast.Style.Success;
      toast.title = "Left Conversation";
      onChanged?.();
      pop();
    } catch (err) {
      const desc = getErrorDescription(err);
      await showFailureToast(err, { title: desc.title });
    }
  }

  return (
    <List
      isLoading={effectiveLoading}
      navigationTitle={`${truncateText(title, 44).text} (Page ${currentPage}/${totalPages})`}
      searchBarPlaceholder="Filter messages on this page..."
      isShowingDetail={messages.length > 0}
    >
      {activeError && messages.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh />
            </ActionPanel>
          }
        />
      ) : messages.length === 0 && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.Envelope}
          title="No Messages"
          description="No direct messages were found on this page."
          actions={
            <ActionPanel>
              <ExtensionActionSection onRefresh={revalidate} primaryRefresh />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={title}
          subtitle={
            thread?.participants.length
              ? `${thread.participants.join(", ")} · Page ${currentPage}/${totalPages}`
              : `Page ${currentPage}/${totalPages}`
          }
        >
          {messages.map((msg, idx) => {
            const snippet = truncateText(msg.text.replace(/\s+/g, " "), 70).text || "(Empty message)";
            const detailMd = sanitizeMarkdownForRaycast(
              [
                `### ${escapeMarkdownText(msg.author)}`,
                msg.created_at ? `*${escapeMarkdownText(formatDisplayDate(msg.created_at))}*` : "",
                msg.text || "_Empty message._",
              ]
                .filter(Boolean)
                .join("\n\n"),
            );
            const convUrl = thread?.url || "";

            return (
              <List.Item
                key={`dm-${msg.message_id}-${idx}`}
                icon={{ source: Icon.Message, tintColor: Color.Blue }}
                title={msg.author}
                subtitle={snippet}
                accessories={msg.created_at ? [{ text: formatDisplayDate(msg.created_at) }] : undefined}
                detail={
                  <List.Item.Detail
                    markdown={detailMd}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label title="From" text={msg.author} />
                        {msg.created_at && (
                          <List.Item.Detail.Metadata.Label title="Date" text={formatDisplayDate(msg.created_at)} />
                        )}
                        {thread?.participants.length ? (
                          <List.Item.Detail.Metadata.Label title="Participants" text={thread.participants.join(", ")} />
                        ) : null}
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Message">
                      <Action.Push
                        title="Read Full Message"
                        icon={Icon.Eye}
                        target={
                          <DirectMessageDetailView message={msg} conversationTitle={title} conversationUrl={convUrl} />
                        }
                      />
                      {convUrl && <Action.OpenInBrowser title="Open Conversation in Browser" url={convUrl} />}
                      <Action.Push
                        title="Reply to Direct Message"
                        icon={Icon.Reply}
                        shortcut={modShortcut(["shift"], "n")}
                        target={
                          <DirectMessageReplyForm
                            conversationRef={thread?.conversation_id || conversationRef}
                            conversationTitle={title}
                            onReplied={() => {
                              setPage("latest");
                              revalidate();
                              onChanged?.();
                            }}
                          />
                        }
                      />
                      <Action.CopyToClipboard
                        title="Copy Message Text"
                        content={msg.text}
                        concealed
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Pagination">
                      {currentPage < totalPages && (
                        <Action
                          title="Next Page"
                          icon={Icon.ArrowRight}
                          shortcut={modShortcut(["shift"], "arrowRight")}
                          onAction={() => setPage(Math.min(totalPages, currentPage + 1))}
                        />
                      )}
                      {currentPage > 1 && (
                        <Action
                          title="Previous Page"
                          icon={Icon.ArrowLeft}
                          shortcut={modShortcut(["shift"], "arrowLeft")}
                          onAction={() => setPage(Math.max(1, currentPage - 1))}
                        />
                      )}
                      {totalPages > 1 && (
                        <Action.Push
                          title="Jump to Page"
                          icon={Icon.Hashtag}
                          shortcut={modShortcut(["shift"], "g")}
                          target={
                            <JumpToPageForm
                              currentPage={currentPage}
                              totalPages={totalPages}
                              onJump={(target) => setPage(target)}
                            />
                          }
                        />
                      )}
                    </ActionPanel.Section>
                    <ExtensionActionSection onRefresh={revalidate} />
                    <ActionPanel.Section title="Manage Conversation">
                      <Action
                        title="Leave Conversation"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        onAction={() => void handleLeaveConversation()}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
