import {
  Action,
  ActionPanel,
  Form,
  Icon,
  launchCommand,
  LaunchType,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { getRecipients, sendMessage, type Message } from "../api";
import { conversationIcon, messagePreview } from "../lib/format";

interface Props {
  /** Fixed recipient (reply). Without it the form shows a recipient picker. */
  conversation?: { id: string; name: string };
  quote?: Message;
  initialRecipientQuery?: string;
  initialMessage?: string;
  initialFiles?: string[];
  onSent?: () => void;
  /** Pop back after sending (when pushed from another view). */
  popOnSent?: boolean;
}

export function ComposeForm(props: Props) {
  const { pop } = useNavigation();
  const [recipientId, setRecipientId] = useState<string | undefined>(props.conversation?.id);
  const [message, setMessage] = useState(props.initialMessage ?? "");
  const [files, setFiles] = useState<string[]>(props.initialFiles ?? []);
  const [sending, setSending] = useState(false);

  const { data: recipients, isLoading } = useCachedPromise(getRecipients, [], {
    execute: !props.conversation,
    onData: (list) => {
      if (recipientId || !props.initialRecipientQuery) return;
      const q = props.initialRecipientQuery.toLowerCase();
      const match =
        list.find((r) => r.name.toLowerCase() === q) ??
        list.find((r) => r.name.toLowerCase().startsWith(q)) ??
        list.find((r) => r.name.toLowerCase().includes(q) || r.number?.includes(q));
      if (match) setRecipientId(match.id);
    },
    onError: (err) => {
      showToast({ style: Toast.Style.Failure, title: "Could not load contacts", message: err.message });
    },
  });

  async function submit() {
    if (!recipientId) {
      await showToast({ style: Toast.Style.Failure, title: "Choose a recipient" });
      return;
    }
    if (!message.trim() && files.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "Nothing to send" });
      return;
    }
    setSending(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Sending…" });
    try {
      const res = await sendMessage({
        conversationId: recipientId,
        message,
        attachments: files,
        quote: props.quote
          ? { authorKey: props.quote.authorKey, timestamp: props.quote.sentAt, text: props.quote.body }
          : undefined,
      });
      if (res.failed.length > 0) {
        toast.style = Toast.Style.Failure;
        toast.title = "Not delivered to everyone";
        toast.message = res.failed.join("\n");
      } else {
        toast.style = Toast.Style.Success;
        toast.title = "Sent";
      }
      props.onSent?.();
      launchCommand({ name: "unread-menu-bar", type: LaunchType.Background }).catch(() => undefined);
      if (props.popOnSent) pop();
      else {
        setMessage("");
        setFiles([]);
      }
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Sending failed";
      toast.message = (err as Error).message;
    } finally {
      setSending(false);
    }
  }

  return (
    <Form
      isLoading={isLoading || sending}
      navigationTitle={props.conversation ? `Message ${props.conversation.name}` : undefined}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send" icon={Icon.Envelope} onSubmit={submit} />
        </ActionPanel>
      }
    >
      {props.conversation ? (
        <Form.Description title="To" text={props.conversation.name} />
      ) : (
        <Form.Dropdown
          id="recipient"
          title="To"
          value={recipientId ?? ""}
          onChange={(v) => setRecipientId(v || undefined)}
          storeValue={false}
          throttle
        >
          <Form.Dropdown.Item value="" title="Choose…" />
          {(recipients ?? []).map((r) => (
            <Form.Dropdown.Item
              key={r.id}
              value={r.id}
              title={r.name}
              icon={conversationIcon(r)}
              keywords={[r.number ?? "", r.username ?? ""].filter(Boolean)}
            />
          ))}
        </Form.Dropdown>
      )}
      {props.quote && (
        <Form.Description title="Replying to" text={`${props.quote.authorName}: ${messagePreview(props.quote)}`} />
      )}
      <Form.TextArea id="message" title="Message" value={message} onChange={setMessage} autoFocus />
      <Form.FilePicker id="files" title="Attachments" value={files} onChange={setFiles} allowMultipleSelection />
    </Form>
  );
}
