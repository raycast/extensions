import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import type { Conversation } from "../types";

interface SendMessageFormProps {
  conversation: Conversation;
  onSend: (conversation: Conversation, prompt: string) => void | Promise<boolean>;
}

interface SendMessageValues extends Form.Values {
  prompt: string;
}

export function SendMessageForm({ conversation, onSend }: SendMessageFormProps) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<SendMessageValues>({
    initialValues: { prompt: "" },
    validation: {
      prompt: (value) => (value?.trim() ? undefined : "Enter a question"),
    },
    onSubmit: async (values) => {
      const prompt = values.prompt.trim();
      // send() returns false when a readiness check rejects the request; keep
      // the form and its input open so nothing is silently lost.
      const sent = await onSend(conversation, prompt);
      if (sent !== false) {
        pop();
      }
      return sent !== false;
    },
  });

  return (
    <Form
      navigationTitle="Send Message"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Message" icon={Icon.ArrowRight} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        {...itemProps.prompt}
        title="Question"
        placeholder="Ask a question…"
        enableMarkdown={false}
        autoFocus
      />
    </Form>
  );
}
