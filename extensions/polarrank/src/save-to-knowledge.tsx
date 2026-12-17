import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { post, useSites } from "./lib/api";
import { SiteDropdown } from "./lib/site-dropdown";

type Values = { siteId: string; url: string; title: string; text: string };

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export default function Command() {
  const { pop } = useNavigation();
  const { data: sites, isLoading } = useSites();
  const { handleSubmit, itemProps, values } = useForm<Values>({
    validation: {
      siteId: FormValidation.Required,
      url: (value) => {
        if (value && !isHttpUrl(value.trim())) return "Enter a full http(s) URL";
      },
      text: (value) => {
        if (value && value.length > 60000) return "Text must be 60,000 characters or fewer";
      },
    },
    async onSubmit(form) {
      const url = form.url.trim();
      const text = form.text.trim();
      if (!url && !text) {
        await showToast({ style: Toast.Style.Failure, title: "Add a URL or some text" });
        return;
      }
      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving to knowledge" });
      try {
        const data = await post<{ knowledge_id?: string; message?: string }>(`/sites/${form.siteId}/knowledge`, {
          ...(url ? { url } : {}),
          ...(text ? { text } : {}),
          ...(form.title.trim() ? { title: form.title.trim() } : {}),
        });
        toast.style = Toast.Style.Success;
        toast.title = "Saved to knowledge";
        toast.message = data.message;
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not save to knowledge";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    },
  });

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save to Knowledge" icon={Icon.Book} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <SiteDropdown sites={sites} itemProps={itemProps.siteId} />
      <Form.TextField
        title="URL"
        placeholder="https://example.com/pricing"
        info="A page, PDF, YouTube video or podcast. Polar Rank extracts the facts."
        {...itemProps.url}
      />
      <Form.Separator />
      <Form.TextField title="Title" placeholder="Pricing notes (optional)" {...itemProps.title} />
      <Form.TextArea
        title="Text"
        placeholder="Or paste facts about your business"
        info={values.url ? "Optional when a URL is set." : "Up to 60,000 characters."}
        {...itemProps.text}
      />
    </Form>
  );
}
