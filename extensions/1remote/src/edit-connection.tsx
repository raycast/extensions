import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { Connection, duplicateConnection, EditableFields, updateConnection } from "./lib/one-remote";

interface EditFormValues {
  DisplayName: string;
  Address: string;
  Port: string;
  UserName: string;
  Domain: string;
  Tags: string;
  Note: string;
  ColorHex: string;
}

interface Props {
  connection: Connection;
  dbPath: string;
  refreshList: () => void;
}

const requireName = (value: string | undefined) => (value?.trim() ? undefined : "The item is required");

function parseTags(value: string) {
  return [
    ...new Set(
      value
        .split(/[,;]/)
        .map((tag) => tag.trim().replace(/^#/, ""))
        .filter(Boolean),
    ),
  ];
}

const withoutCarriageReturns = (text: string) => text.replace(/\r\n?/g, "\n");

// Raycast leaves out fields that are not shown, and may return a note with other line breaks than 1Remote stored.
function getChangedFields(values: Partial<EditFormValues>, initialValues: EditFormValues): Partial<EditableFields> {
  const changed: Partial<EditableFields> = {};
  for (const key of ["DisplayName", "Address", "Port", "UserName", "Domain", "ColorHex"] as const) {
    const value = values[key];
    if (value === undefined || value === initialValues[key]) continue;
    if (value.trim() !== initialValues[key]) changed[key] = value.trim();
  }
  if (values.Tags !== undefined && values.Tags !== initialValues.Tags) {
    const tags = parseTags(values.Tags);
    if (tags.join(", ") !== initialValues.Tags) changed.Tags = tags;
  }
  if (values.Note !== undefined && withoutCarriageReturns(values.Note) !== withoutCarriageReturns(initialValues.Note)) {
    changed.Note = values.Note;
  }
  return changed;
}

export default function EditConnectionForm({ connection, dbPath, refreshList }: Props) {
  const { pop } = useNavigation();
  const hasDomain = typeof connection.json.Domain === "string";
  const initialValues: EditFormValues = {
    DisplayName: connection.name,
    Address: connection.address,
    Port: connection.port,
    UserName: connection.userName,
    Domain: (connection.json.Domain as string | undefined) ?? "",
    Tags: connection.tags.join(", "),
    Note: connection.note,
    ColorHex: connection.json.ColorHex ?? "",
  };

  const { handleSubmit, itemProps } = useForm<EditFormValues>({
    initialValues,
    validation: {
      DisplayName: requireName,
      Port: (value) =>
        value && (!/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > 65535)
          ? "Port must be a number between 1 and 65535"
          : undefined,
      ColorHex: (value) =>
        value && !/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value) ? "Use #RRGGBB or #AARRGGBB" : undefined,
    },
    async onSubmit(values) {
      try {
        const changed = getChangedFields(values, initialValues);
        if (Object.keys(changed).length === 0) {
          await showToast({ style: Toast.Style.Success, title: "No changes to save" });
          pop();
          return;
        }
        await updateConnection(dbPath, connection.id, changed);
        await showToast({
          style: Toast.Style.Success,
          title: "Connection saved",
          message: "1Remote picks it up within about 20 seconds",
        });
        refreshList();
        pop();
      } catch (error) {
        refreshList();
        await showFailureToast(error, { title: "Could not save connection" });
      }
    },
  });

  return (
    <Form
      navigationTitle={`Edit ${connection.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Connection" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Protocol" text={connection.protocol} />
      <Form.TextField title="Name" placeholder="Connection name" {...itemProps.DisplayName} />
      <Form.TextField title="Address" placeholder="Host name or IP address" {...itemProps.Address} />
      <Form.TextField title="Port" placeholder="3389" {...itemProps.Port} />
      <Form.TextField title="User Name" placeholder="User name" {...itemProps.UserName} />
      {hasDomain && <Form.TextField title="Domain" placeholder="Domain" {...itemProps.Domain} />}
      <Form.TextField title="Tags" placeholder="tag1, tag2" info="Comma-separated" {...itemProps.Tags} />
      <Form.TextArea title="Note" placeholder="Notes about this connection" enableMarkdown {...itemProps.Note} />
      <Form.TextField title="Color" placeholder="#FF15C600" {...itemProps.ColorHex} />
      <Form.Description text="Passwords, credentials and protocol-specific settings are encrypted or complex — edit those in 1Remote." />
    </Form>
  );
}

export function DuplicateConnectionForm({ connection, dbPath, refreshList }: Props) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ DisplayName: string }>({
    initialValues: { DisplayName: `${connection.name} (copy)` },
    validation: { DisplayName: requireName },
    async onSubmit(values) {
      try {
        await duplicateConnection(dbPath, connection.id, values.DisplayName.trim());
        await showToast({ style: Toast.Style.Success, title: "Connection duplicated" });
        refreshList();
        pop();
      } catch (error) {
        refreshList();
        await showFailureToast(error, { title: "Could not duplicate connection" });
      }
    },
  });

  return (
    <Form
      navigationTitle={`Duplicate ${connection.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Duplicate Connection" icon={Icon.CopyClipboard} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="New Name" placeholder="Connection name" {...itemProps.DisplayName} />
      <Form.Description text="All settings, including the saved password, are copied. Edit the copy afterwards to change the address." />
    </Form>
  );
}
