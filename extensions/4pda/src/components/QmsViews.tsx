import { useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm, usePromise } from "@raycast/utils";
import { fourPda } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import {
  buildMarkdownTable,
  escapeMarkdownLinkLabel,
  escapeMarkdownText,
  formatDisplayDate,
  modShortcut,
  sanitizeMarkdownForRaycast,
  truncateText,
} from "../lib/markdown";
import type { QmsMessage } from "../lib/types";
import { FORUM_BASE } from "../lib/urls";
import { ExtensionActionSection } from "./CommonActions";

interface SendQmsMessageFormProps {
  threadId: number;
  memberId?: number;
  threadTitle: string;
  afterMessageId?: number;
  onSent?: () => void;
}

interface SendQmsValues {
  message: string;
}

/** Pushed form to send a QMS message into an existing conversation (single non-retried POST). */
export function SendQmsMessageForm({
  threadId,
  memberId,
  threadTitle,
  afterMessageId,
  onSent,
}: SendQmsMessageFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<SendQmsValues>({
    initialValues: { message: "" },
    validation: { message: FormValidation.Required },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Sending QMS Message...",
        });
        const res = await fourPda.sendQmsMessage({
          threadId,
          memberId,
          message: values.message,
          afterMessageId,
        });
        if (!res.ok) {
          throw new Error(res.error || "4PDA rejected the QMS message.");
        }
        toast.style = Toast.Style.Success;
        toast.title = "Message Sent";
        toast.message = threadTitle;
        onSent?.();
        pop();
      } catch (err) {
        const info = getErrorDescription(err);
        await showFailureToast(err, { title: info.title });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Send QMS Message"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Message" icon={Icon.Envelope} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Conversation" text={threadTitle} />
      <Form.TextArea
        id="message"
        title="Message"
        placeholder="Type your private QMS message..."
        info="Sent as a single non-retried windows-1251 POST."
        value={itemProps.message.value}
        error={itemProps.message.error}
        onChange={itemProps.message.onChange}
        onBlur={itemProps.message.onBlur}
      />
    </Form>
  );
}

interface CreateQmsThreadFormProps {
  initialUsername?: string;
  onCreated?: () => void;
}

interface CreateQmsValues {
  username: string;
  title: string;
  message: string;
}

/** Pushed form to start a new 4PDA QMS private conversation (single non-retried POST). */
export function CreateQmsThreadForm({ initialUsername, onCreated }: CreateQmsThreadFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps } = useForm<CreateQmsValues>({
    initialValues: {
      username: initialUsername || "",
      title: "",
      message: "",
    },
    validation: {
      username: FormValidation.Required,
      title: FormValidation.Required,
      message: FormValidation.Required,
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: "Creating QMS Conversation...",
        });
        const res = await fourPda.createQmsThread({
          username: values.username,
          title: values.title,
          message: values.message,
        });
        if (!res.ok) {
          throw new Error(res.error || "4PDA could not create the QMS conversation.");
        }
        toast.style = Toast.Style.Success;
        toast.title = "Conversation Created";
        toast.message = `Sent to ${values.username.trim()}`;
        onCreated?.();
        pop();
      } catch (err) {
        const info = getErrorDescription(err);
        await showFailureToast(err, { title: info.title });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="New QMS Conversation"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Conversation" icon={Icon.NewDocument} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="username"
        title="Recipient Username"
        placeholder="4PDA username"
        value={itemProps.username.value}
        error={itemProps.username.error}
        onChange={itemProps.username.onChange}
        onBlur={itemProps.username.onBlur}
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
        placeholder="Write your first message..."
        value={itemProps.message.value}
        error={itemProps.message.error}
        onChange={itemProps.message.onChange}
        onBlur={itemProps.message.onBlur}
      />
    </Form>
  );
}

interface QmsMessageDetailViewProps {
  message: QmsMessage;
  senderLabel: string;
  threadTitle: string;
  threadUrl: string;
}

function QmsMessageDetailView({ message, senderLabel, threadTitle, threadUrl }: QmsMessageDetailViewProps) {
  const blocks: string[] = [
    `# ${escapeMarkdownText(senderLabel)}`,
    sanitizeMarkdownForRaycast(message.text || "_Empty message_"),
  ];
  if (message.attachments && message.attachments.length > 0) {
    blocks.push(
      "## Attachments",
      buildMarkdownTable(
        ["File", "Size"],
        message.attachments.map((att) => [`[${escapeMarkdownLinkLabel(att.filename)}](${att.url})`, att.size || "—"]),
      ),
    );
  }

  return (
    <Detail
      navigationTitle={threadTitle}
      markdown={blocks.join("\n\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="From" text={senderLabel} />
          {message.date && <Detail.Metadata.Label title="Date" text={formatDisplayDate(message.date)} />}
          <Detail.Metadata.Label title="Message ID" text={String(message.message_id)} />
          <Detail.Metadata.Link title="Thread" target={threadUrl} text="Open on 4pda.to" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Thread in Browser" url={threadUrl} />
          <Action.CopyToClipboard
            title="Copy Message Text"
            content={message.text}
            concealed
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel>
      }
    />
  );
}

interface QmsThreadViewProps {
  threadId: number;
  memberId?: number;
  initialTitle?: string;
  initialUsername?: string;
}

/** Pushed list view showing messages inside a 4PDA QMS thread with split preview & Send form. */
export function QmsThreadView({ threadId, memberId, initialTitle, initialUsername }: QmsThreadViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);
  const [newestFirst, setNewestFirst] = useState(true);
  const [showDetail, setShowDetail] = useState(true);

  const { data, error, isLoading, revalidate } = usePromise(
    async (tid: number, mid: number | undefined) => {
      const thread = await fourPda.getQmsThread({ threadId: tid, memberId: mid, signal: abortable.current?.signal });
      return { key: `${tid}|${mid ?? ""}`, thread };
    },
    [threadId, memberId],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load QMS Thread",
      },
    },
  );

  const currentKey = `${threadId}|${memberId ?? ""}`;
  const thread = data?.key === currentKey ? data.thread : undefined;
  const resolvedTitle = thread?.thread_title || initialTitle || `QMS Thread #${threadId}`;
  const partnerName = thread?.username || initialUsername || (memberId === 0 ? "4PDA System" : "Contact");
  const resolvedMid = thread?.member_id ?? memberId;
  const threadUrl = `${FORUM_BASE}?act=qms${resolvedMid !== undefined ? `&mid=${resolvedMid}` : ""}&t=${threadId}`;

  const messages = thread ? (newestFirst ? [...thread.messages].reverse() : thread.messages) : [];
  const lastMsgId = thread?.messages.length ? thread.messages[thread.messages.length - 1].message_id : undefined;

  return (
    <List
      isLoading={isLoading}
      navigationTitle={resolvedTitle}
      isShowingDetail={showDetail && messages.length > 0}
      searchBarPlaceholder="Filter messages in thread..."
      actions={
        <ActionPanel>
          <Action.Push
            title="Send Message"
            icon={Icon.Envelope}
            target={
              <SendQmsMessageForm
                threadId={threadId}
                memberId={resolvedMid}
                threadTitle={resolvedTitle}
                afterMessageId={lastMsgId}
                onSent={revalidate}
              />
            }
          />
          <ExtensionActionSection onRefresh={revalidate} webUrl={threadUrl} />
        </ActionPanel>
      }
    >
      {error && !thread ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(error).title}
          description={getErrorDescription(error).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={revalidate}
                primaryRefresh={!getErrorDescription(error).needsAuth}
                promoteAuthSetup={getErrorDescription(error).needsAuth}
                webUrl={threadUrl}
              />
            </ActionPanel>
          }
        />
      ) : messages.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Bubble}
          title="No Messages Yet"
          description="Send a message to start this QMS conversation."
          actions={
            <ActionPanel>
              <Action.Push
                title="Send Message"
                icon={Icon.Envelope}
                target={
                  <SendQmsMessageForm
                    threadId={threadId}
                    memberId={resolvedMid}
                    threadTitle={resolvedTitle}
                    afterMessageId={lastMsgId}
                    onSent={revalidate}
                  />
                }
              />
              <ExtensionActionSection onRefresh={revalidate} webUrl={threadUrl} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={partnerName}
          subtitle={`${messages.length} message${messages.length === 1 ? "" : "s"} · ${newestFirst ? "Newest first" : "Oldest first"}`}
        >
          {messages.map((msg) => {
            const sender = msg.is_own ? "You" : partnerName;
            const preview = truncateText(msg.text.replace(/\s+/g, " ").trim() || "(Attachment)", 90).text;
            const detailMd = [
              `### ${escapeMarkdownText(sender)}${msg.date ? ` · ${escapeMarkdownText(formatDisplayDate(msg.date))}` : ""}`,
              "",
              sanitizeMarkdownForRaycast(msg.text || "_Empty message_"),
              ...(msg.attachments?.length
                ? [
                    "",
                    buildMarkdownTable(
                      ["Attachment", "Size"],
                      msg.attachments.map((att) => [
                        `[${escapeMarkdownLinkLabel(att.filename)}](${att.url})`,
                        att.size || "—",
                      ]),
                    ),
                  ]
                : []),
            ].join("\n");

            return (
              <List.Item
                key={msg.message_id}
                title={preview}
                subtitle={!showDetail ? sender : undefined}
                icon={
                  msg.is_own
                    ? { source: Icon.ArrowUpCircle, tintColor: Color.Blue }
                    : { source: Icon.Bubble, tintColor: msg.is_unread ? Color.Orange : Color.SecondaryText }
                }
                accessories={
                  !showDetail
                    ? [
                        ...(msg.is_unread ? [{ tag: { value: "Unread", color: Color.Orange } }] : []),
                        ...(msg.date ? [{ text: formatDisplayDate(msg.date) }] : []),
                      ]
                    : msg.is_unread
                      ? [{ tag: { value: "New", color: Color.Orange } }]
                      : undefined
                }
                detail={<List.Item.Detail markdown={detailMd} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Message">
                      <Action.Push
                        title="Read Full Message"
                        icon={Icon.Eye}
                        target={
                          <QmsMessageDetailView
                            message={msg}
                            senderLabel={sender}
                            threadTitle={resolvedTitle}
                            threadUrl={threadUrl}
                          />
                        }
                      />
                      <Action.OpenInBrowser title="Open Thread in Browser" url={threadUrl} />
                      <Action.Push
                        title="Send Message"
                        icon={Icon.Envelope}
                        shortcut={modShortcut(["shift"], "n")}
                        target={
                          <SendQmsMessageForm
                            threadId={threadId}
                            memberId={resolvedMid}
                            threadTitle={resolvedTitle}
                            afterMessageId={lastMsgId}
                            onSent={revalidate}
                          />
                        }
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="View & Copy">
                      <Action
                        title={newestFirst ? "Sort Oldest First" : "Sort Newest First"}
                        icon={Icon.ArrowUp}
                        shortcut={modShortcut(["shift"], "s")}
                        onAction={() => setNewestFirst((v) => !v)}
                      />
                      <Action
                        title={showDetail ? "Hide Detail Pane" : "Show Detail Pane"}
                        icon={Icon.Sidebar}
                        shortcut={modShortcut(["shift"], "d")}
                        onAction={() => setShowDetail((v) => !v)}
                      />
                      <Action.CopyToClipboard
                        title="Copy Message Text"
                        content={msg.text}
                        concealed
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <ExtensionActionSection onRefresh={revalidate} webUrl={threadUrl} />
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

interface QmsDialogsViewProps {
  memberId: number;
  username: string;
}

/** Pushed list of QMS conversation threads with a specific 4PDA contact. */
export function QmsDialogsView({ memberId, username }: QmsDialogsViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);

  const { data, error, isLoading, revalidate } = usePromise(
    async (mid: number) => {
      const dialogs = await fourPda.getQmsDialogs(mid, abortable.current?.signal);
      return { key: mid, dialogs };
    },
    [memberId],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load QMS Conversations",
      },
    },
  );

  const dialogs = data?.key === memberId ? data.dialogs : [];
  const contactUrl = `${FORUM_BASE}?act=qms&mid=${memberId}`;

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`QMS · ${username}`}
      searchBarPlaceholder={`Filter threads with ${username}...`}
    >
      {error && dialogs.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(error).title}
          description={getErrorDescription(error).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={revalidate}
                primaryRefresh={!getErrorDescription(error).needsAuth}
                promoteAuthSetup={getErrorDescription(error).needsAuth}
                webUrl={contactUrl}
              />
            </ActionPanel>
          }
        />
      ) : dialogs.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Envelope}
          title="No Conversations Found"
          description={`Start a new QMS conversation with ${username}.`}
          actions={
            <ActionPanel>
              <Action.Push
                title="New Conversation"
                icon={Icon.NewDocument}
                target={
                  <CreateQmsThreadForm initialUsername={memberId > 0 ? username : undefined} onCreated={revalidate} />
                }
              />
              <ExtensionActionSection onRefresh={revalidate} webUrl={contactUrl} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={`Conversations with ${username}`}
          subtitle={`${dialogs.length} thread${dialogs.length === 1 ? "" : "s"}`}
        >
          {dialogs.map((dialog) => (
            <List.Item
              key={dialog.thread_id}
              title={dialog.title}
              icon={
                dialog.unread_count > 0
                  ? { source: Icon.Envelope, tintColor: Color.Orange }
                  : { source: Icon.Bubble, tintColor: Color.SecondaryText }
              }
              accessories={[
                ...(dialog.unread_count > 0
                  ? [{ tag: { value: `${dialog.unread_count} unread`, color: Color.Orange } }]
                  : []),
                ...(dialog.date ? [{ text: formatDisplayDate(dialog.date) }] : []),
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="Conversation">
                    <Action.Push
                      title="Open Conversation"
                      icon={Icon.Bubble}
                      target={
                        <QmsThreadView
                          threadId={dialog.thread_id}
                          memberId={dialog.member_id ?? memberId}
                          initialTitle={dialog.title}
                          initialUsername={dialog.username || username}
                        />
                      }
                    />
                    <Action.OpenInBrowser title="Open Thread in Browser" url={dialog.url} />
                    <Action.Push
                      title="New Conversation"
                      icon={Icon.NewDocument}
                      shortcut={modShortcut(["shift"], "n")}
                      target={
                        <CreateQmsThreadForm
                          initialUsername={memberId > 0 ? username : undefined}
                          onCreated={revalidate}
                        />
                      }
                    />
                    <Action.CopyToClipboard
                      title="Copy Thread URL"
                      content={dialog.url}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel.Section>
                  <ExtensionActionSection onRefresh={revalidate} webUrl={contactUrl} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
