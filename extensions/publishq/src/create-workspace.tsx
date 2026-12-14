import { Action, ActionPanel, Form, Icon, open, showToast, Toast } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { ApiKeyRequired } from "./components/api-key-required";
import { ClientProps, withApiKey } from "./components/with-api-key";
import { APP_URL, PublishQApiError, unwrap } from "./lib/api";
import { workspaceIcon } from "./lib/ui";
import { buildCreateWorkspaceRequest, validateWorkspace, WORKSPACE_COLORS, WorkspaceFormValues } from "./lib/workspace";
import { useState } from "react";

function CreateWorkspace({ client }: ClientProps) {
  const [authError, setAuthError] = useState<string>();
  const { handleSubmit, itemProps, setValidationError, reset } = useForm<WorkspaceFormValues>({
    initialValues: { name: "", description: "", color: WORKSPACE_COLORS[0].value },
    async onSubmit(values) {
      const errors = validateWorkspace(values);
      const fields = Object.keys(errors) as (keyof WorkspaceFormValues)[];
      if (fields.length > 0) {
        fields.forEach((field) => setValidationError(field, errors[field]));
        return false;
      }
      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating workspace…" });
      try {
        const workspace = await unwrap(client.workspaces.create(buildCreateWorkspaceRequest(values)));
        toast.style = Toast.Style.Success;
        toast.title = `Created ${workspace.name}`;
        toast.primaryAction = {
          title: "Open in PublishQ",
          onAction: () => open(`${APP_URL}/app/workspaces/${encodeURIComponent(workspace.id)}`),
        };
        reset();
        return true;
      } catch (error) {
        if (error instanceof PublishQApiError && error.isAuthError) setAuthError(error.message);
        toast.style = Toast.Style.Failure;
        toast.title = "Could not create the workspace";
        toast.message = error instanceof Error ? error.message : String(error);
        return false;
      }
    },
  });

  if (authError) {
    return <ApiKeyRequired reason={authError} />;
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Workspace" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Client A" {...itemProps.name} />
      <Form.TextArea title="Description" placeholder="Optional" enableMarkdown={false} {...itemProps.description} />
      <Form.Dropdown title="Color" {...itemProps.color}>
        {WORKSPACE_COLORS.map((color) => (
          <Form.Dropdown.Item
            key={color.value}
            value={color.value}
            title={color.title}
            icon={workspaceIcon(color.value)}
          />
        ))}
      </Form.Dropdown>
      <Form.Description text="Move accounts into the workspace in PublishQ, under Workspaces." />
    </Form>
  );
}

export default withApiKey(CreateWorkspace);
