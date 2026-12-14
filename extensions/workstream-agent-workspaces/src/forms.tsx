import {
  Action,
  ActionPanel,
  Form,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, useForm, usePromise } from "@raycast/utils";
import {
  createArgs,
  listTemplates,
  ownerArgs,
  workstream,
} from "./workstream.ts";
import type { Settings } from "./workstream.ts";

export async function changeStream(
  settings: Settings,
  args: string[],
  pending: string,
  done: string,
  onDone: () => void,
) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: pending,
  });
  try {
    await workstream(settings, args);
    toast.style = Toast.Style.Success;
    toast.title = done;
    onDone();
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Workstream action failed";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

type Done = () => void;

export function NewStreamForm({
  settings,
  initialTemplate = "",
  onDone,
}: {
  settings: Settings;
  initialTemplate?: string;
  onDone: Done;
}) {
  const { data: templates, isLoading } = usePromise(listTemplates, [settings]);
  const { handleSubmit, itemProps } = useForm<{
    name: string;
    template: string;
    branch: string;
    owner: string;
  }>({
    initialValues: { template: initialTemplate, owner: settings.owner ?? "" },
    validation: { name: FormValidation.Required },
    async onSubmit(values) {
      await changeStream(
        settings,
        createArgs(
          values.name.trim(),
          values.template,
          values.branch?.trim(),
          values.owner?.trim(),
        ),
        "Creating workstream…",
        "Workstream created",
        onDone,
      );
    },
  });
  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Workstream"
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Name"
        placeholder="feature-auth"
        {...itemProps.name}
      />
      <Form.Dropdown title="Template" {...itemProps.template}>
        <Form.Dropdown.Item value="" title="Empty Workstream" />
        {templates?.map((template) => (
          <Form.Dropdown.Item
            key={template.name}
            value={template.name}
            title={template.name}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField
        title="Branch"
        placeholder="Defaults to the workstream name"
        {...itemProps.branch}
      />
      <Form.TextField
        title="Claim As"
        placeholder="Optional lease owner"
        {...itemProps.owner}
      />
    </Form>
  );
}

export function AddRepositoryForm({
  settings,
  name,
  onDone,
}: {
  settings: Settings;
  name: string;
  onDone: Done;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ base: string; alias: string }>({
    validation: { base: FormValidation.Required },
    async onSubmit({ base, alias }) {
      const targetAlias = alias?.trim();
      const args = [
        "add",
        "--stream",
        name,
        ...ownerArgs(settings),
        ...(targetAlias ? ["--alias", targetAlias] : []),
      ];
      await changeStream(
        settings,
        [...args, "--", base.trim()],
        "Adding repository…",
        "Repository added",
        () => {
          onDone();
          pop();
        },
      );
    },
  });
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Repository" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Base Alias or Absolute Path"
        placeholder="web or /Users/you/code/web"
        {...itemProps.base}
      />
      <Form.TextField
        title="Checkout Directory"
        placeholder="Defaults to the repository name"
        {...itemProps.alias}
      />
    </Form>
  );
}

export function SaveTemplateForm({
  settings,
  name,
  onDone,
}: {
  settings: Settings;
  name: string;
  onDone: Done;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{
    template: string;
    description: string;
  }>({
    validation: { template: FormValidation.Required },
    async onSubmit({ template, description }) {
      const args = [
        "template",
        "save",
        "--stream",
        name,
        "--description",
        description?.trim() ?? "",
        "--",
        template.trim(),
      ];
      await changeStream(
        settings,
        args,
        "Saving template…",
        "Template saved",
        () => {
          onDone();
          pop();
        },
      );
    },
  });
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Template" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Template Name"
        placeholder="platform"
        {...itemProps.template}
      />
      <Form.TextField
        title="Description"
        placeholder="Web and API"
        {...itemProps.description}
      />
    </Form>
  );
}
