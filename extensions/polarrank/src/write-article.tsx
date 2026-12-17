import { Action, ActionPanel, Form, Icon, open, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { articleAppUrl, post, useSites } from "./lib/api";
import { SiteDropdown } from "./lib/site-dropdown";

type Values = { siteId: string; keyword: string };

export default function Command() {
  const { pop } = useNavigation();
  const { data: sites, isLoading } = useSites();
  const { handleSubmit, itemProps } = useForm<Values>({
    validation: {
      siteId: FormValidation.Required,
      keyword: (value) => (!value || value.trim().length < 2 ? "Enter at least 2 characters" : undefined),
    },
    async onSubmit(values) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Starting article" });
      try {
        const data = await post<{ article_id: string; status?: string }>(`/sites/${values.siteId}/articles/generate`, {
          keyword: values.keyword.trim(),
        });
        const url = articleAppUrl({ id: data.article_id, site_id: values.siteId });
        toast.style = Toast.Style.Success;
        toast.title = "Article started";
        toast.message = "Polar Rank is writing it. It will be ready for review in a few minutes.";
        toast.primaryAction = { title: "Open in Polar Rank", onAction: () => open(url) };
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not start the article";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    },
  });

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Write Article" icon={Icon.Pencil} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <SiteDropdown sites={sites} itemProps={itemProps.siteId} />
      <Form.TextField
        title="Keyword"
        placeholder="best crm for small agencies"
        info="A keyword or buyer question. Uses one article from your monthly quota."
        {...itemProps.keyword}
      />
    </Form>
  );
}
