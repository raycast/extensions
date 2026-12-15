import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { DEFAULT_MODEL, goalArgs, modelAndThinking } from "@/lib/cli";
import { ModelDropdown } from "@/lib/components/ModelDropdown";
import { ProjectDropdown } from "@/lib/components/ProjectDropdown";
import { RunDetail } from "@/lib/components/RunDetail";
import { ThinkingDropdown } from "@/lib/components/ThinkingDropdown";
import { getSettings, parsePositiveInteger } from "@/lib/preferences";
import { assertAllowedFolder } from "@/lib/projects";
import { confirmAndLaunch } from "@/lib/start";

interface Values {
  project: string;
  objective: string;
  tokenBudget: string;
  model: string;
  thinking: string;
}

export default function StartGoal() {
  const { push } = useNavigation();
  const settings = getSettings();

  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: {
      tokenBudget: String(settings.goalTokenBudget),
      model: DEFAULT_MODEL,
      thinking: settings.defaultThinking ?? "default",
    },
    validation: {
      project: FormValidation.Required,
      objective: (value) => {
        if (!value?.trim()) return "Describe what the goal should achieve";
        if (value.trim().startsWith("--")) return 'Cannot start with "--"';
        if (value.trim().startsWith("/")) return 'Cannot start with "/": it would run as a session command';
      },
      tokenBudget: (value) => (parsePositiveInteger(value) ? undefined : "A whole number of tokens, at least 1"),
    },
    async onSubmit(values) {
      try {
        const cwd = await assertAllowedFolder(values.project);
        const tokenBudget = parsePositiveInteger(values.tokenBudget) ?? settings.goalTokenBudget;
        const choice = modelAndThinking(settings, values.model, values.thinking);
        const objective = values.objective.trim();
        const run = await confirmAndLaunch({
          kind: "goal",
          cwd,
          objective,
          tokenBudget,
          ...choice,
          args: goalArgs({ cwd, objective, tokenBudget, ...choice, backgroundWaitMs: settings.backgroundWaitMs }),
        });
        if (!run) return;
        await showToast({ style: Toast.Style.Success, title: "Goal started" });
        push(<RunDetail runId={run.meta.id} />);
      } catch (error) {
        await showFailureToast(error, { title: "Could not start the goal" });
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start Goal" icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <ProjectDropdown {...itemProps.project} />
      <Form.TextArea
        {...itemProps.objective}
        title="Objective"
        placeholder="Port the test suite to vitest and make it pass"
        info="The goal keeps going across turns until the agent audits its work and completes it, gets blocked, or uses its budget."
      />
      <Form.TextField
        {...itemProps.tokenBudget}
        title="Token Budget"
        placeholder="2000000"
        info="Passed as --goal-token-budget."
      />
      <Form.Separator />
      <ModelDropdown {...itemProps.model} />
      <ThinkingDropdown {...itemProps.thinking} />
    </Form>
  );
}
