import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { askArgs, modelAndThinking } from "@/lib/cli";
import { getDefaultModel } from "@/lib/default-model";
import { ProjectDropdown } from "@/lib/components/ProjectDropdown";
import { RunDetail } from "@/lib/components/RunDetail";
import { getSettings } from "@/lib/preferences";
import { assertAllowedFolder } from "@/lib/projects";
import { confirmAndLaunch } from "@/lib/start";

interface Values {
  project: string;
  question: string;
}

export default function QuickAsk() {
  const { push } = useNavigation();
  const settings = getSettings();

  const { handleSubmit, itemProps } = useForm<Values>({
    validation: {
      project: FormValidation.Required,
      question: (value) => {
        if (!value?.trim()) return "Ask a question";
        if (value.trim().startsWith("/")) return 'Cannot start with "/": it would run as a session command';
      },
    },
    async onSubmit(values) {
      try {
        const cwd = await assertAllowedFolder(values.project);
        const question = values.question.trim();
        const choice = modelAndThinking(settings, await getDefaultModel());
        const run = await confirmAndLaunch({
          kind: "ask",
          cwd,
          objective: question,
          ...choice,
          args: askArgs({ cwd, question, ...choice }),
        });
        if (run) push(<RunDetail runId={run.meta.id} />);
      } catch (error) {
        await showFailureToast(error, { title: "Could not ask Unharnessed" });
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Ask" icon={Icon.QuestionMark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <ProjectDropdown {...itemProps.project} />
      <Form.TextArea
        {...itemProps.question}
        title="Question"
        placeholder="Which modules import the legacy HTTP client?"
        info="The agent can read and run code in this folder to answer. The answer appears when the run ends."
      />
    </Form>
  );
}
