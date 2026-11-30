import { Action, ActionPanel, Detail, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm, FormValidation } from "@raycast/utils";
import { createDraftStudy, DURATIONS, LANGUAGES, RESEARCH_TYPES, Study } from "./lib/frank";

type Values = {
  name: string;
  goal: string;
  audience: string;
  questions: string;
  language: string;
  duration: string;
  researchType: string;
};

const FRANK_APP_URL = "https://app.hifrank.ai";

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function DraftCreated({ study }: { study: Study }) {
  const markdown = [
    `# ${study.name}`,
    "",
    "Your study is saved in Frank as a **draft**. Nobody can take it and no credits are spent until you publish it in Frank.",
    "",
    "Next: open Frank, review the questions, then publish to get the interview link you share with participants.",
  ].join("\n");
  return (
    <Detail
      navigationTitle="Draft Created"
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Frank" url={FRANK_APP_URL} />
          <Action.CopyToClipboard title="Copy Study ID" content={study.id} />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { push } = useNavigation();
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { language: "en", duration: "10", researchType: "discovery" },
    validation: {
      name: FormValidation.Required,
      goal: FormValidation.Required,
      audience: FormValidation.Required,
      questions: (value) => (value && lines(value).length > 0 ? undefined : "Add at least one question"),
    },
    async onSubmit(values) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating draft study in Frank" });
      try {
        const study = await createDraftStudy({
          name: values.name.trim(),
          goals: lines(values.goal),
          audience: values.audience.trim(),
          questions: lines(values.questions),
          language: values.language,
          duration: Number(values.duration),
          researchType: values.researchType,
        });
        toast.style = Toast.Style.Success;
        toast.title = "Draft study created";
        push(<DraftCreated study={study} />);
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not create the study";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Draft Study" icon={Icon.Microphone} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Frank runs AI-moderated voice interviews. This creates a draft; you publish it in Frank." />
      <Form.TextField title="Study Name" placeholder="Why new users don't upgrade" {...itemProps.name} />
      <Form.TextArea
        title="Study Goal"
        placeholder="One goal per line, e.g. Learn what stops users from upgrading"
        {...itemProps.goal}
      />
      <Form.TextField title="Audience" placeholder="Users who signed up in the last 30 days" {...itemProps.audience} />
      <Form.TextArea
        title="Questions"
        placeholder="One question per line. Frank asks these and follows up on the answers."
        {...itemProps.questions}
      />
      <Form.Dropdown title="Language" {...itemProps.language}>
        {LANGUAGES.map((l) => (
          <Form.Dropdown.Item key={l.value} value={l.value} title={l.title} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown title="Interview Length" {...itemProps.duration}>
        {DURATIONS.map((d) => (
          <Form.Dropdown.Item key={d} value={String(d)} title={`${d} minutes`} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown title="Study Type" {...itemProps.researchType}>
        {RESEARCH_TYPES.map((t) => (
          <Form.Dropdown.Item key={t.value} value={t.value} title={t.title} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
