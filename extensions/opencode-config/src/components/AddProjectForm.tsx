import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import fs from "node:fs";
import { pinProject } from "../lib/projects";
import { updateProjectList } from "../lib/raycast";

interface Values {
  folders: string[];
}

export function AddProjectForm({ onAdded }: { onAdded?: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<Values>({
    async onSubmit(values) {
      const folders = values.folders.filter((f) => fs.existsSync(f) && fs.statSync(f).isDirectory());
      await updateProjectList((list) => folders.reduce(pinProject, list));
      await showToast({
        style: Toast.Style.Success,
        title: folders.length === 1 ? "Project added" : `${folders.length} projects added`,
      });
      onAdded?.();
      pop();
    },
    validation: {
      folders: FormValidation.Required,
    },
  });

  return (
    <Form
      navigationTitle="Add Project"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Project" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Pick one or more project folders. Folders without OpenCode config are fine — you can create one from the list." />
      <Form.FilePicker
        title="Folders"
        allowMultipleSelection
        canChooseDirectories
        canChooseFiles={false}
        {...itemProps.folders}
      />
    </Form>
  );
}
