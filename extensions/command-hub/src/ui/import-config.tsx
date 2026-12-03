import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { parseConfigJson } from "../domain/schema";
import type { HubConfig } from "../domain/types";
import { confirmImport, importedToastMessage } from "./import-helpers";
import { showError, showSuccess } from "./toast";

interface ImportConfigFormProps {
  current?: HubConfig;
  onImport: (config: HubConfig) => Promise<void>;
}

type Values = {
  json: string;
};

export function ImportConfigForm({ current, onImport }: ImportConfigFormProps) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, setValidationError } = useForm<Values>({
    validation: { json: (value) => ((value ?? "").trim() ? undefined : "Paste a configuration JSON string.") },
    async onSubmit(values) {
      const parsed = parseConfigJson(values.json ?? "");
      if (!parsed.ok) {
        setValidationError("json", parsed.error);
        return;
      }
      if (!(await confirmImport(parsed, current))) return;
      try {
        await onImport(parsed.config);
        await showSuccess("Configuration imported", importedToastMessage(parsed));
        pop();
      } catch (error) {
        await showError("Could not import configuration", error);
      }
    },
  });

  return (
    <Form
      navigationTitle="Paste Configuration JSON"
      actions={
        <ActionPanel>
          <Action.SubmitForm<Values>
            title="Validate and Import…"
            icon={Icon.Download}
            style={Action.Style.Destructive}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        title="JSON"
        placeholder='{"version":1,"sections":[],"items":[],...}'
        {...itemProps.json}
        autoFocus
      />
      <Form.Description
        title="Safety"
        text="Paste exported Command Hub JSON here, or use Import from Clipboard. There is no file picker. The JSON is validated and normalized before use."
      />
      <Form.Description
        title="Export"
        text="Use Export Configuration to copy the current configuration JSON to the clipboard."
      />
    </Form>
  );
}
