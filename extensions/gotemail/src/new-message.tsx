import { Action, ActionPanel, Form, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { accounts, addresses, send } from "./gotemail";
import { say } from "./reply-form";

/// A new message, from the account chosen; GotEmail shows it before it goes.
export default function Command() {
  const { data, isLoading } = usePromise(accounts);
  async function submit(values: { account: string; to: string; cc: string; subject: string; body: string }) {
    const to = addresses(values.to);
    if (to.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "Say who it goes to" });
      return;
    }
    if (!values.body.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Write the message first" });
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Waiting for you in GotEmail…" });
    try {
      const outcome = await send({
        to,
        cc: addresses(values.cc),
        subject: values.subject,
        body: values.body,
        account: values.account || undefined,
      });
      // The form stays, with what was written, unless GotEmail took the message.
      if (say(toast, outcome)) await popToRoot();
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: "GotEmail didn't take the message" });
    }
  }
  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send" icon={Icon.Envelope} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="account" title="From" storeValue>
        {(data ?? []).map((account) => (
          <Form.Dropdown.Item key={account.id} value={account.id} title={`${account.name} <${account.address}>`} />
        ))}
      </Form.Dropdown>
      <Form.TextField id="to" title="To" placeholder="name@example.com" />
      <Form.TextField id="cc" title="Cc" placeholder="Optional" />
      <Form.TextField id="subject" title="Subject" placeholder="Message subject" />
      <Form.TextArea id="body" title="Message" placeholder="Write your message" enableMarkdown={false} />
      <Form.Description text="GotEmail shows the message to you before it goes; nothing is sent until you approve it there." />
    </Form>
  );
}
