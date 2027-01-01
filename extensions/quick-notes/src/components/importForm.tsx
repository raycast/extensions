import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { importNotes } from "../services/transfer";
import { getTintColor } from "../utils/utils";

export default function ImportForm() {
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Import Notes"
            icon={{ source: Icon.Download, tintColor: getTintColor("green") }}
            onSubmit={(values: { files?: string[] }) => importNotes(values.files ?? [])}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title="Choose Markdown Files"
        info="Only .md files will be imported"
        allowMultipleSelection
      />
    </Form>
  );
}
