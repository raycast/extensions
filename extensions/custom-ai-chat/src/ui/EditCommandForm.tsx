import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { loadModelCatalogSync } from "../config/providers";
import { groupModelsByProvider } from "../lib/model";
import type { ManagedCommand } from "../types";
import { getCommandFields, type FieldDescriptor } from "./command-fields";

/** Render one field descriptor as a Form control, including the dynamic Model picker. */
function renderField(field: FieldDescriptor, groups: ReturnType<typeof groupModelsByProvider>) {
  switch (field.control) {
    case "dropdown":
      return (
        <Form.Dropdown
          key={field.key}
          id={field.key}
          title={field.title}
          defaultValue={field.defaultValue}
          info={field.info}
        >
          {field.options?.map((option) => (
            <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
          ))}
        </Form.Dropdown>
      );
    case "textfield":
      return (
        <Form.TextField
          key={field.key}
          id={field.key}
          title={field.title}
          defaultValue={field.defaultValue}
          placeholder={field.placeholder}
          info={field.info}
        />
      );
    case "textarea":
      return (
        <Form.TextArea
          key={field.key}
          id={field.key}
          title={field.title}
          defaultValue={field.defaultValue}
          placeholder={field.placeholder}
          info={field.info}
        />
      );
    case "model":
      return (
        <Form.Dropdown
          key={field.key}
          id={field.key}
          title={field.title}
          defaultValue={field.defaultValue}
          info={field.info}
        >
          <Form.Dropdown.Item value="auto" title="Auto" />
          {[...groups.entries()].map(([providerId, group]) => (
            <Form.Dropdown.Section key={providerId} title={group.name}>
              {group.models.map((model) => (
                <Form.Dropdown.Item key={model.key} value={model.key} title={model.modelName} />
              ))}
            </Form.Dropdown.Section>
          ))}
        </Form.Dropdown>
      );
    case "description":
      return <Form.Description key={field.key} title={field.title} text={field.descriptionText ?? ""} />;
  }
}

/** Validate then apply every field descriptor; preserves the command's discriminated union type. */
function buildUpdatedCommand<T extends ManagedCommand>(
  command: T,
  fields: FieldDescriptor<T>[],
  values: Form.Values,
): { updated: T; error?: string } {
  for (const field of fields) {
    const error = field.validate?.(values, command);
    if (error) return { updated: command, error };
  }
  const updated = fields.reduce((current, field) => (field.apply ? field.apply(values, current) : current), command);
  return { updated };
}

export function EditCommandForm({
  command,
  onSave,
}: {
  command: ManagedCommand;
  onSave: (updated: ManagedCommand) => void;
}) {
  const { pop } = useNavigation();
  const catalog = loadModelCatalogSync();
  const groups = groupModelsByProvider(catalog.status === "ready" ? catalog.models : []);
  const fields = command.kind === "conversation" ? getCommandFields(command) : getCommandFields(command);

  const handleSubmit = async (values: Form.Values) => {
    const { updated, error } =
      command.kind === "conversation"
        ? buildUpdatedCommand(command, getCommandFields(command), values)
        : buildUpdatedCommand(command, getCommandFields(command), values);
    if (error) {
      await showToast({ style: Toast.Style.Failure, title: error });
      return;
    }

    try {
      await onSave(updated);
      await showToast({ style: Toast.Style.Success, title: "Command saved" });
      pop();
    } catch (saveError) {
      await showFailureToast(saveError, { title: "Failed to save command" });
    }
  };

  return (
    <Form
      navigationTitle={`Edit ${command.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Command" text={command.title} />
      <Form.Description title="Description" text={command.description} />
      {fields.map((field) => renderField(field, groups))}
    </Form>
  );
}
