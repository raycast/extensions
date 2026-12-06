import { Action, ActionPanel, Alert, Color, confirmAlert, Detail, Form, Icon, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { allRules, executeWorkflow } from "../../lib/actions/workflow-flows";
import { showFailure } from "../../lib/feedback";
import type { Preferences } from "../../lib/prefs";
import { checkWorkflow } from "../../lib/workflows/check";
import { describeStep } from "../../lib/workflows/engine";
import { isDestructive, type Workflow } from "../../lib/workflows/types";
import { defaultInputValues } from "../../lib/workflows/variables";
import { DryRunView } from "./DryRunView";
import { RunResultView } from "./RunResultView";

/**
 * Runs a workflow on paths: asks for its inputs, refuses to start on errors, asks for approval when a
 * step uses the Trash, then shows the result with Roll Back.
 */
export function RunWorkflowView({
  paths,
  workflow,
  prefs,
  initialInputs,
}: {
  paths: string[];
  workflow: Workflow;
  prefs: Preferences;
  /** From a deep link: skips the inputs form. */
  initialInputs?: Record<string, string>;
}) {
  const { push } = useNavigation();
  const [inputs, setInputs] = useState<Record<string, string> | undefined>(
    initialInputs ?? (workflow.inputs.length ? undefined : {}),
  );
  const issues = usePromise(async () => checkWorkflow(workflow, await allRules()), [], { onError: () => undefined });
  const [running, setRunning] = useState(false);

  async function run(values: Record<string, string>) {
    const destructive = workflow.steps.filter(isDestructive);
    if (destructive.length) {
      const ok = await confirmAlert({
        title: `Run “${workflow.name}”?`,
        message: `It moves files to the Trash (${destructive.map(describeStep).join(", ")}). FileKit's Undo can't restore those; you can from the Trash in Finder.`,
        primaryAction: { title: "Run", style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return;
    }
    setRunning(true);
    try {
      const { result, run } = await executeWorkflow(paths, workflow, values, prefs);
      push(<RunResultView run={run} outputs={result.paths} prefs={prefs} />);
    } catch (e) {
      await showFailure(e);
    } finally {
      setRunning(false);
    }
  }

  if (!inputs) {
    return (
      <Form
        navigationTitle={workflow.name}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Continue"
              icon={Icon.ArrowRight}
              onSubmit={(v: Record<string, string>) => setInputs(v)}
            />
          </ActionPanel>
        }
      >
        <Form.Description text={`${workflow.name} asks for:`} />
        {workflow.inputs.map((i) => (
          <Form.TextField
            key={i.key}
            id={i.key}
            title={i.label}
            defaultValue={i.defaultValue}
            info={`Used as {input.${i.key}}`}
          />
        ))}
      </Form>
    );
  }

  const errors = (issues.data ?? []).filter((i) => i.level === "error");
  const warnings = (issues.data ?? []).filter((i) => i.level === "warning");
  if (errors.length) {
    return (
      <Detail
        navigationTitle={workflow.name}
        markdown={`# Can't run “${workflow.name}”\n\n${errors.map((e) => `- ${e.message}`).join("\n")}\n\nEdit the workflow in **Manage Workflows** to fix this.`}
      />
    );
  }
  const values = { ...defaultInputValues(workflow.inputs), ...inputs };
  return (
    <List
      isLoading={issues.isLoading || running}
      navigationTitle={workflow.name}
      searchBarPlaceholder={`${paths.length} item${paths.length === 1 ? "" : "s"} · ${workflow.steps.length} steps`}
    >
      <List.Section title="Steps">
        {workflow.steps.map((s, i) => (
          <List.Item
            key={i}
            title={`${i + 1}. ${describeStep(s)}`}
            icon={isDestructive(s) ? { source: Icon.Trash, tintColor: Color.Red } : Icon.ChevronRight}
            accessories={
              s.onError && s.onError !== "stop" ? [{ tag: s.onError === "skip" ? "skip on error" : "retry" }] : []
            }
            actions={
              <ActionPanel>
                <Action title="Run" icon={Icon.Play} onAction={() => run(values)} />
                <Action.Push
                  title="Dry Run"
                  icon={Icon.Eye}
                  shortcut={{ modifiers: ["cmd"], key: "d" }}
                  target={
                    <DryRunView
                      paths={paths}
                      workflow={workflow}
                      inputs={values}
                      prefs={prefs}
                      onRun={() => run(values)}
                    />
                  }
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {warnings.length > 0 && (
        <List.Section title="Heads Up">
          {warnings.map((w, i) => (
            <List.Item key={i} title={w.message} icon={{ source: Icon.Warning, tintColor: Color.Orange }} />
          ))}
        </List.Section>
      )}
    </List>
  );
}
