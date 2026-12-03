import { useState } from "react";
import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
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
  const [jsonError, setJsonError] = useState<string>();

  async function handleSubmit(values: Values) {
    const parsed = parseConfigJson(values.json ?? "");
    if (!parsed.ok) {
      setJsonError(parsed.error);
      return false;
    }
    if (!(await confirmImport(parsed, current))) return false;

    try {
      await onImport(parsed.config);
      await showSuccess("Configuration imported", importedToastMessage(parsed));
      pop();
    } catch (error) {
      await showError("Could not import configuration", error);
      return false;
    }
  }

  return (
    <Form
      navigationTitle="Paste Configuration JSON"
      actions={
        <ActionPanel>
          <Action.SubmitForm<Values> title="Validate and Import…" icon={Icon.Download} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="json"
        title="JSON"
        placeholder='{"version":1,"sections":[],"items":[],...}'
        error={jsonError}
        onChange={() => setJsonError(undefined)}
        autoFocus
      />
      <Form.Description
        title="Safety"
        text="Paste exported Command Hub JSON here, or use Import from Clipboard. There is no file picker. The JSON is validated and normalised before use."
      />
      <Form.Description
        title="Export"
        text="Use Export Configuration to copy the current configuration JSON to the clipboard."
      />
    </Form>
  );
}
