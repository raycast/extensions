import { Action, ActionPanel, Detail, Form, Icon, List, useNavigation } from "@raycast/api";
import { useCachedPromise, usePromise, withAccessToken } from "@raycast/utils";
import { useState } from "react";
import { ContinueInChatAcademiaAction } from "./components/paper-actions";
import { getResearchWorkflow, listResearchWorkflows } from "./lib/api";
import { authorize, oauthClient } from "./lib/auth";
import { ErrorEmptyView, errorMessage, showError } from "./lib/feedback";
import { humanize } from "./lib/markdown";
import type { ResearchWorkflow, WorkflowGuidance } from "./lib/types";

export function guidanceText(guidance: WorkflowGuidance): string {
  return guidance.messages
    .map((message) => (typeof message.content === "string" ? message.content : (message.content.text ?? "")))
    .filter(Boolean)
    .join("\n\n");
}

function WorkflowGuidanceView(props: { workflow: ResearchWorkflow; args: Record<string, string> }) {
  const { data, isLoading, error } = usePromise(() => getResearchWorkflow(props.workflow.name, props.args), [], {
    onError: (failure) => showError(failure, "Could not load workflow"),
  });
  const text = data ? guidanceText(data) : "";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={props.workflow.title}
      markdown={
        error
          ? `# ${props.workflow.title}\n\n${errorMessage(error)}`
          : data
            ? `# ${props.workflow.title}\n\n${text}`
            : ""
      }
      actions={
        data ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Workflow Prompt" content={text} />
            <Action.Paste title="Paste Workflow Prompt" content={text} />
            <ContinueInChatAcademiaAction text={text} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

function WorkflowForm(props: { workflow: ResearchWorkflow }) {
  const { push } = useNavigation();
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <Form
      navigationTitle={props.workflow.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Get Workflow"
            icon={Icon.List}
            onSubmit={(values: Record<string, string>) => {
              const missing = props.workflow.arguments.filter((arg) => arg.required && !values[arg.name]?.trim());
              if (missing.length) return setErrors(Object.fromEntries(missing.map((arg) => [arg.name, "Required"])));
              const args = Object.fromEntries(
                Object.entries(values)
                  .filter(([, value]) => value?.trim())
                  .map(([key, value]) => [key, value.trim()]),
              );
              push(<WorkflowGuidanceView workflow={props.workflow} args={args} />);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={`${props.workflow.description} Getting the workflow uses no credits; it returns step-by-step guidance for an AI assistant.`}
      />
      {props.workflow.arguments.map((arg) => (
        <Form.TextArea
          key={arg.name}
          id={arg.name}
          title={humanize(arg.name) + (arg.required ? "" : " (Optional)")}
          placeholder={arg.schema.description || humanize(arg.name)}
          info={arg.schema.description}
          error={errors[arg.name]}
          onChange={() => setErrors((current) => ({ ...current, [arg.name]: "" }))}
          enableMarkdown={false}
        />
      ))}
    </Form>
  );
}

function ResearchWorkflows() {
  const { data, isLoading, error, revalidate } = useCachedPromise(listResearchWorkflows, [], {
    keepPreviousData: true,
  });
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search research workflows">
      {error && !data ? <ErrorEmptyView error={error} onRetry={revalidate} /> : null}
      {(data?.workflows ?? []).map((workflow) => (
        <List.Item
          key={workflow.name}
          icon={Icon.List}
          title={workflow.title}
          subtitle={workflow.description}
          keywords={workflow.name.split("_")}
          accessories={[{ text: `${workflow.arguments.filter((arg) => arg.required).length} required` }]}
          actions={
            <ActionPanel>
              <Action.Push title="Fill in Workflow" icon={Icon.Pencil} target={<WorkflowForm workflow={workflow} />} />
              <Action.CopyToClipboard title="Copy Workflow Name" content={workflow.name} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default withAccessToken({ authorize, client: oauthClient })(ResearchWorkflows);
