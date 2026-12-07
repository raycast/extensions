import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useRef, type ReactElement } from "react";

import { loadReplySource, type ThreadTarget } from "../lib/conversation";
import type { ReplySource } from "../lib/reply";
import { fetchFailure, showFailure } from "../lib/errors";
import { addressError, recipientFields } from "../lib/addresses";
import type { Session } from "../lib/session";

type Values = { readonly to: string; readonly cc: string; readonly body: string };

const NO_SOURCE: ReplySource = { messageId: null, recipients: [] };

type ReplyProps = {
  readonly session: Session;
  readonly target: ThreadTarget;
  readonly conversationId: string;
  readonly onSent: () => void;
};

function ReplyFields(props: ReplyProps & { readonly source: ReplySource }): ReactElement {
  const { pop } = useNavigation();
  const attempt = useRef<{ readonly fingerprint: string; readonly idempotencyKey: string }>(undefined);
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { to: props.source.recipients.join(", "), cc: "", body: "" },
    validation: {
      to: (value) => addressError(value, true),
      cc: (value) => addressError(value, false),
      body: (value) => (value?.trim() ? undefined : "Write a reply"),
    },
    onSubmit: async (values) => {
      const request = { ...recipientFields(values), text: values.body };
      const { messageId } = props.source;
      const fingerprint = JSON.stringify({ messageId, request });
      const current =
        attempt.current?.fingerprint === fingerprint ? attempt.current : { fingerprint, idempotencyKey: randomUUID() };
      attempt.current = current;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending reply" });
      try {
        const options = { idempotencyKey: current.idempotencyKey };
        const { mailboxes } = props.session.client;
        await (messageId === null
          ? mailboxes.replyToInboxThread(props.target.mailbox.id, props.conversationId, request, options)
          : mailboxes.replyToInboxMessage(props.target.mailbox.id, messageId, request, options));
        toast.style = Toast.Style.Success;
        toast.title = "Reply sent";
        props.onSent();
        pop();
      } catch (error) {
        toast.hide();
        await showFailure("Could not send the reply", error, { permission: "send_mail", session: props.session });
      }
    },
  });

  return (
    <Form
      navigationTitle={`Reply: ${props.target.subject}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Reply" icon={Icon.Airplane} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="From" text={props.target.mailbox.email} />
      <Form.TextField title="To" placeholder="Separated by commas" {...itemProps.to} />
      <Form.TextField title="Cc" placeholder="Optional, separated by commas" {...itemProps.cc} />
      <Form.TextArea title="Message" placeholder="Write your reply" enableMarkdown={false} {...itemProps.body} />
    </Form>
  );
}

export function ReplyForm(props: ReplyProps): ReactElement {
  const loaded = usePromise(
    (mailbox: ThreadTarget["mailbox"], conversationId: string) =>
      loadReplySource(props.session, mailbox, conversationId),
    [props.target.mailbox, props.conversationId],
    { onError: fetchFailure(() => loaded.revalidate(), { permission: "mail_read", session: props.session }) },
  );
  const source = loaded.data ?? (loaded.error ? NO_SOURCE : undefined);
  if (!source) return <Form isLoading={loaded.isLoading} navigationTitle={`Reply: ${props.target.subject}`} />;
  return <ReplyFields {...props} source={source} />;
}
