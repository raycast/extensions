import { Action, ActionPanel, Form, Icon, open, showToast, Toast } from "@raycast/api";
import { FormValidation, useForm, usePromise } from "@raycast/utils";
import { currentKey, LIBRARY_PAGE, slashtype, SlashtypeError } from "./api";
import { Connect } from "./connect";

type Values = { keyword: string; name: string; text: string };

/** The same rule the website applies to a keyword: no spaces, at most 64 characters. */
function keywordProblem(value: string | undefined): string | undefined {
  const keyword = (value ?? "").trim();
  if (!keyword) return "Type the keyword that expands, for example /addr";
  if (/\s/.test(keyword)) return "A keyword has no spaces";
  if (keyword.length > 64) return "A keyword has at most 64 characters";
  return undefined;
}

function CreateSnippetForm(props: { onCreated?: () => void }) {
  const { handleSubmit, itemProps, reset } = useForm<Values>({
    async onSubmit(values) {
      const keyword = values.keyword.trim();
      const toast = await showToast({ style: Toast.Style.Animated, title: `Adding ${keyword}` });
      try {
        await slashtype("/api/v1/snippets", {
          method: "POST",
          body: { keyword, name: values.name.trim(), text: values.text },
        });
        toast.style = Toast.Style.Success;
        toast.title = `Added ${keyword}`;
        toast.message = "Every computer you connected types it after its next sync.";
        reset({ keyword: "", name: "", text: "" });
        props.onCreated?.();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = `${keyword} was not added`;
        toast.message = error instanceof Error ? error.message : String(error);
        const upgrade = error instanceof SlashtypeError ? error.upgrade : undefined;
        if (upgrade) toast.primaryAction = { title: "See the Personal Library", onAction: () => open(upgrade) };
      }
    },
    validation: {
      keyword: keywordProblem,
      text: FormValidation.Required,
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Snippet" icon={Icon.Plus} onSubmit={handleSubmit} />
          <Action.OpenInBrowser title="Open Library" url={LIBRARY_PAGE} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Keyword"
        placeholder="/addr"
        info="What you type to get the text."
        {...itemProps.keyword}
      />
      <Form.TextField title="Name" placeholder="Home address" {...itemProps.name} />
      <Form.TextArea
        title="Text"
        placeholder="What the keyword turns into"
        enableMarkdown={false}
        {...itemProps.text}
      />
    </Form>
  );
}

export default function Command(props: { onCreated?: () => void }) {
  const { data: key, isLoading, revalidate } = usePromise(currentKey, []);
  if (isLoading) return <Form isLoading />;
  if (!key) return <Connect onConnected={revalidate} />;
  return <CreateSnippetForm {...props} />;
}
