import { Action, ActionPanel, Form, Icon, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { composeInMailMate, splitAddresses } from "./lib/mailmate";

type Values = {
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  attachments: string[];
};

const ADDRESS = /^[^\s@<>]+@[^\s@<>]+$|<[^\s@<>]+@[^\s@<>]+>$/;

function checkAddresses(text: string | undefined): string | undefined {
  const bad = splitAddresses(text).find((part) => !ADDRESS.test(part));
  return bad ? `"${bad}" is not an email address` : undefined;
}

export default function ComposeMail() {
  const { handleSubmit, itemProps } = useForm<Values>({
    async onSubmit(values) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Opening MailMate" });
      try {
        await composeInMailMate({
          to: splitAddresses(values.to),
          cc: splitAddresses(values.cc),
          bcc: splitAddresses(values.bcc),
          subject: values.subject.trim() || undefined,
          body: values.body,
          attachments: values.attachments,
        });
        await toast.hide();
        await showHUD("Message opened in MailMate");
        await popToRoot({ clearSearchBar: true });
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, { title: "Could not open the message in MailMate" });
      }
    },
    validation: {
      to: checkAddresses,
      cc: checkAddresses,
      bcc: checkAddresses,
    },
    initialValues: { attachments: [] },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open in MailMate" icon={Icon.Envelope} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="MailMate opens the message so that you can check it and send it. Raycast does not send it." />
      <Form.TextField title="To" placeholder="name@example.com, other@example.com" {...itemProps.to} />
      <Form.TextField title="Cc" placeholder="Optional" {...itemProps.cc} />
      <Form.TextField title="Bcc" placeholder="Optional" {...itemProps.bcc} />
      <Form.TextField title="Subject" {...itemProps.subject} />
      <Form.TextArea title="Message" placeholder="Markdown is supported" enableMarkdown {...itemProps.body} />
      <Form.FilePicker
        title="Attachments"
        allowMultipleSelection
        canChooseDirectories={false}
        {...itemProps.attachments}
      />
    </Form>
  );
}
