import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef } from "react";
import { Message, Outcome, send, sender, taken } from "./gotemail";

/// A reply in the message's thread; GotEmail shows it before it goes.
export function ReplyForm({ message }: { message: Message }) {
  const { pop } = useNavigation();
  // As in New Message: one request at a time.
  const sending = useRef(false);
  async function submit(values: { body: string; all: boolean }) {
    if (sending.current) return;
    if (!values.body.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Write the reply first" });
      return;
    }
    sending.current = true;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Waiting for you in GotEmail…" });
    try {
      // The form stays, with what was written, unless GotEmail took the reply.
      if (say(toast, await send({ replyTo: message.id, all: values.all, body: values.body }))) pop();
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "GotEmail didn't take the reply" });
    } finally {
      sending.current = false;
    }
  }
  return (
    <Form
      navigationTitle={`Reply to ${sender(message)}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send" icon={Icon.Envelope} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="To" text={`${sender(message)} <${message.from.email}>`} />
      <Form.Description
        title="Subject"
        text={message.subject.toLowerCase().startsWith("re:") ? message.subject : `Re: ${message.subject}`}
      />
      <Form.TextArea id="body" title="Reply" placeholder="Your reply" enableMarkdown={false} />
      <Form.Checkbox id="all" label="Reply to everyone" defaultValue={false} />
    </Form>
  );
}

/// What came of a message to send, in its toast. True when GotEmail took it, so its form can close.
export function say(toast: Toast, outcome: Outcome): boolean {
  switch (outcome.outcome) {
    case "approved":
      toast.style = Toast.Style.Success;
      toast.title = "Sent from GotEmail";
      toast.message = outcome.detail;
      break;
    case "editing":
      toast.style = Toast.Style.Success;
      toast.title = "Opened in GotEmail for you to finish";
      break;
    case "waiting":
      toast.style = Toast.Style.Success;
      toast.title = "Waiting for you in GotEmail";
      break;
    case "rejected":
      toast.style = Toast.Style.Failure;
      toast.title = "Turned down in GotEmail";
      break;
    default:
      toast.style = Toast.Style.Failure;
      toast.title = outcome.detail || "It was not sent";
  }
  return taken(outcome);
}
