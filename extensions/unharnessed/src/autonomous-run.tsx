import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { DEFAULT_MODEL, autonomousArgs, modelAndThinking, parseGates } from "@/lib/cli";
import type { AutonomousLimits } from "@/lib/cli";
import { ModelDropdown } from "@/lib/components/ModelDropdown";
import { ProjectDropdown } from "@/lib/components/ProjectDropdown";
import { RunDetail } from "@/lib/components/RunDetail";
import { ThinkingDropdown } from "@/lib/components/ThinkingDropdown";
import { isWindows } from "@/lib/platform";
import { getSettings, parsePositiveInteger } from "@/lib/preferences";
import { assertAllowedFolder } from "@/lib/projects";
import { confirmAndLaunch } from "@/lib/start";

interface Values {
  project: string;
  objective: string;
  gates: string;
  maxTurns: string;
  maxContinuations: string;
  maxTokens: string;
  timeoutMinutes: string;
  model: string;
  thinking: string;
}

const optionalNumber = (value?: string) =>
  value?.trim() && !parsePositiveInteger(value) ? "A whole number, at least 1, or empty" : undefined;

export default function AutonomousRun() {
  const { push } = useNavigation();
  const settings = getSettings();

  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { model: DEFAULT_MODEL, thinking: settings.defaultThinking ?? "default" },
    validation: {
      project: FormValidation.Required,
      objective: (value) => {
        if (!value?.trim()) return "Describe what the run should achieve";
        if (value.trim().startsWith("--")) return 'Cannot start with "--"';
        if (value.trim().startsWith("/")) return 'Cannot start with "/": it would run as a session command';
      },
      gates: (value) => {
        const gates = parseGates(value ?? "");
        if (gates.length === 0) return "Add at least one gate command";
        if (gates.some((gate) => gate.startsWith("--"))) return 'A gate cannot start with "--"';
      },
      maxTurns: optionalNumber,
      maxContinuations: optionalNumber,
      maxTokens: optionalNumber,
      timeoutMinutes: optionalNumber,
    },
    async onSubmit(values) {
      try {
        const cwd = await assertAllowedFolder(values.project);
        const gates = parseGates(values.gates);
        const limits: AutonomousLimits = {
          maxTurns: parsePositiveInteger(values.maxTurns),
          maxContinuations: parsePositiveInteger(values.maxContinuations),
          maxTokens: parsePositiveInteger(values.maxTokens),
          timeoutMinutes: parsePositiveInteger(values.timeoutMinutes),
        };
        const choice = modelAndThinking(settings, values.model, values.thinking);
        const objective = values.objective.trim();
        const run = await confirmAndLaunch({
          kind: "autonomous",
          cwd,
          objective,
          gates,
          limits,
          ...choice,
          args: autonomousArgs({
            cwd,
            objective,
            gates,
            limits,
            ...choice,
            backgroundWaitMs: settings.backgroundWaitMs,
          }),
        });
        if (!run) return;
        await showToast({ style: Toast.Style.Success, title: "Autonomous run started" });
        push(<RunDetail runId={run.meta.id} />);
      } catch (error) {
        await showFailureToast(error, { title: "Could not start the run" });
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start Autonomous Run" icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <ProjectDropdown {...itemProps.project} />
      <Form.TextArea {...itemProps.objective} title="Objective" placeholder="Make the parser accept trailing commas" />
      <Form.TextArea
        {...itemProps.gates}
        title="Gate Commands"
        placeholder={"cargo test\ncargo clippy -- -D warnings"}
        info={`One command per line. The run ends only when every gate passes or a limit is hit.${
          isWindows ? " Gates run through bash: install Git Bash and keep it on PATH." : ""
        }`}
      />
      <Form.Separator />
      <Form.Description text="Limits: leave empty to keep Unharnessed's defaults (12 turns, 3 continuations, 80K tokens, 30 minutes)." />
      <Form.TextField {...itemProps.maxTurns} title="Max Turns" placeholder="12" />
      <Form.TextField {...itemProps.maxContinuations} title="Max Continuations" placeholder="3" />
      <Form.TextField {...itemProps.maxTokens} title="Max Tokens" placeholder="80000" />
      <Form.TextField {...itemProps.timeoutMinutes} title="Timeout (Minutes)" placeholder="30" />
      <Form.Separator />
      <ModelDropdown {...itemProps.model} />
      <ThinkingDropdown {...itemProps.thinking} />
    </Form>
  );
}
