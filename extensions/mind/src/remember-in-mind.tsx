import { Action, ActionPanel, Form, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { rememberEntry } from "./api";

interface RememberValues {
  title: string;
  content: string;
  tags: string;
}

export default function Command() {
  const { handleSubmit, itemProps } = useForm<RememberValues>({
    async onSubmit(values) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving to MIND..." });
      try {
        const tags = values.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        await rememberEntry(values.title.trim(), values.content.trim(), tags);
        toast.style = Toast.Style.Success;
        toast.title = "Saved to MIND";
        toast.message = values.title.trim() || undefined;
        await popToRoot();
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, { title: "Could not save to MIND" });
      }
    },
    validation: {
      content: (value) => (value && value.trim() ? undefined : "Content is required"),
    },
  });

  return (
    <Form
      navigationTitle="Remember in MIND"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save to MIND" icon={Icon.SaveDocument} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Saved as a private entry in your MIND knowledge graph. Nothing is posted publicly." />
      <Form.TextField title="Title" placeholder="What is this about?" {...itemProps.title} />
      <Form.TextArea title="Content" placeholder="What should MIND remember?" enableMarkdown {...itemProps.content} />
      <Form.TextField title="Tags" placeholder="Comma separated, optional" {...itemProps.tags} />
    </Form>
  );
}
