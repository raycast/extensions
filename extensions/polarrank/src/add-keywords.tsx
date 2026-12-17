import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { post, useSites } from "./lib/api";
import { SiteDropdown } from "./lib/site-dropdown";

type Values = { siteId: string; keywords: string };

function splitKeywords(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  );
}

export default function Command() {
  const { pop } = useNavigation();
  const { data: sites, isLoading } = useSites();
  const { handleSubmit, itemProps } = useForm<Values>({
    validation: {
      siteId: FormValidation.Required,
      keywords: (value) => {
        const count = splitKeywords(value ?? "").length;
        if (count === 0) return "Enter at least one keyword";
        if (count > 200) return "Add at most 200 keywords at a time";
      },
    },
    async onSubmit(values) {
      const keywords = splitKeywords(values.keywords);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Adding keywords" });
      try {
        await post(`/sites/${values.siteId}/keywords`, { keywords });
        toast.style = Toast.Style.Success;
        toast.title = keywords.length === 1 ? "Keyword added" : `${keywords.length} keywords added`;
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not add keywords";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    },
  });

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Keywords" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <SiteDropdown sites={sites} itemProps={itemProps.siteId} />
      <Form.TextArea
        title="Keywords"
        placeholder={"best crm for small agencies\nhow much does a crm cost"}
        info="One keyword or buyer question per line, up to 200."
        {...itemProps.keywords}
      />
    </Form>
  );
}
