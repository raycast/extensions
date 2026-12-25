import { Action, ActionPanel, Form } from "@raycast/api";
import { useForm } from "@raycast/utils";

export function LabelForm(props: { initialLabel: string; onSubmit: (label: string) => void }) {
  const { handleSubmit, itemProps } = useForm<{ label: string }>({
    initialValues: { label: props.initialLabel },
    validation: { label: (value) => (value?.trim() ? undefined : "Enter a label") },
    onSubmit: ({ label }) => props.onSubmit(label.trim()),
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Label" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Label" placeholder="A city or a person, e.g. Tokyo or Aiko" {...itemProps.label} />
    </Form>
  );
}
