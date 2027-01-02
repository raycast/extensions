import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { PipelineStep, savedStep } from "../lib/pipelines";
import { savePipeline } from "./storage";

interface SavePipelineFormProps {
  chainSteps: PipelineStep[];
  onSaved?: () => void;
  stepTitleResolver?: (commandId: string) => string;
}

export function SavePipelineForm({ chainSteps, onSaved, stepTitleResolver }: SavePipelineFormProps) {
  const { pop } = useNavigation();
  const defaultName = `Chain (${chainSteps.length} steps)`;

  return (
    <Form
      navigationTitle="Save Chain as Pipeline"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Pipeline"
            icon={Icon.SaveDocument}
            onSubmit={async (values: { name: string; description: string }) => {
              const name = (values.name ?? "").trim();
              if (!name) {
                await showFailureToast("Pipeline name is required", { title: "Missing Name" });
                return;
              }
              try {
                await savePipeline({
                  id: `custom.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 6)}`,
                  name,
                  description: (values.description ?? "").trim() || undefined,
                  builtIn: false,
                  steps: chainSteps.map(savedStep),
                });
                onSaved?.();
                await showToast({
                  style: Toast.Style.Success,
                  title: "Pipeline saved",
                  message: name,
                });
                pop();
              } catch (err) {
                await showFailureToast(err, { title: "Failed to save pipeline" });
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Pipeline Name" placeholder="e.g. Clean & Format" defaultValue={defaultName} />
      <Form.TextArea
        id="description"
        title="Description"
        placeholder="Optional description of what this pipeline does..."
      />
      <Form.Description
        title="Steps"
        text={chainSteps
          .map((step, idx) => `${idx + 1}. ${stepTitleResolver ? stepTitleResolver(step.commandId) : step.commandId}`)
          .join("\n")}
      />
    </Form>
  );
}
