import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useStore } from "../hooks/useStore";
import { exportNotes } from "../services/transfer";
import { getTintColor } from "../utils/utils";

export default function ExportForm() {
  const { notes } = useStore();

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Export Notes"
            icon={{ source: Icon.Download, tintColor: getTintColor("green") }}
            onSubmit={(values: { folders?: string[] }) => exportNotes(values.folders?.[0])}
          />
        </ActionPanel>
      }
    >
      {notes.length === 0 && <Form.Description text="No notes to export. Create a new note before exporting." />}
      <Form.FilePicker
        id="folders"
        title="Choose Export Folder"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        info="Choose a folder to export all your notes once"
      />
    </Form>
  );
}
