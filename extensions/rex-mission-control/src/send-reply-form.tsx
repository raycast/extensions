import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { Session, Tab } from "./lib/model";
import { copyError } from "./lib/setup";
import { send } from "./lib/rex";

type Props = { session: Session; tab: Tab; block: string; onSent?: () => void };

/** Types a reply into the pane, without switching to Rex */
export function SendReplyForm({ session, tab, block, onSent }: Props) {
  const { pop } = useNavigation();
  const busy = useRef(false);
  const [isLoading, setLoading] = useState(false);
  const { handleSubmit, itemProps } = useForm<{ text: string; submit: boolean }>({
    initialValues: { text: "", submit: true },
    validation: { text: (text) => (text ? undefined : "Type the reply to send") },
    async onSubmit({ text, submit }) {
      if (busy.current) return;
      busy.current = true;
      setLoading(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: `Sending to ${tab.name}` });
      try {
        await send(session.host, session.id, block, text, submit);
        toast.style = Toast.Style.Success;
        toast.title = `Sent to ${tab.name}`;
        onSent?.();
        pop();
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, { title: "Couldn't Send the Reply", primaryAction: copyError(error) });
      } finally {
        busy.current = false;
        setLoading(false);
      }
    },
  });

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={`Reply to ${tab.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Reply" icon={Icon.Message} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="To" text={[session.label, tab.name, session.host].filter(Boolean).join(" › ")} />
      <Form.TextArea title="Reply" placeholder="Type a reply or a command" autoFocus {...itemProps.text} />
      <Form.Checkbox label="Press Return after sending" {...itemProps.submit} />
    </Form>
  );
}
