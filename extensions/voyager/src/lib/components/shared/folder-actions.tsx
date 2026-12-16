import { Action, ActionPanel, Clipboard, Form, Icon, showToast, Toast, trash, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import {
  clipboardFilePath,
  createFolder,
  readableFile,
  runEntryOperation,
  validItemName,
  type FileSelection,
} from "$lib/voyager/operations";
import { useFileOperation } from "./use-file-operation";

type Props = { directory: FileSelection; onMutated: () => void };

function NewFolder({ directory, onMutated }: Props) {
  const { pop } = useNavigation();
  const perform = useFileOperation(onMutated, pop);
  const { handleSubmit, itemProps } = useForm<{ name: string }>({
    initialValues: { name: "" },
    validation: {
      name: (name) => (validItemName(name ?? "") ? undefined : "Enter a folder name without slashes or colons."),
    },
    onSubmit: ({ name }) => perform("create", () => createFolder(directory, name)),
  });
  return (
    <Form
      navigationTitle="New Folder"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Folder" icon={Icon.Folder} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.name} title="Folder Name" placeholder="New Folder" autoFocus />
      <Form.Description title="Location" text={directory.path} />
    </Form>
  );
}

/** These actions apply to the displayed folder, including when there is no selected row. */
export function FolderActions({ directory, onMutated }: Props) {
  const perform = useFileOperation(onMutated);
  async function pasteHere() {
    let contents: Clipboard.ReadContent;
    try {
      contents = await Clipboard.read();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn’t Read Clipboard", message: "Copy the file again and retry." });
      return;
    }
    const path = clipboardFilePath(contents.file);
    const source = path ? await readableFile(path) : undefined;
    if (!source) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No File to Paste",
        message: "Copy a local file and try again.",
      });
      return;
    }
    await perform("copy", () => runEntryOperation(source, { kind: "copy", directory }, trash));
  }
  return (
    <ActionPanel.Section title="Current Folder">
      <Action.Push
        title="New Folder"
        icon={Icon.Folder}
        target={<NewFolder directory={directory} onMutated={onMutated} />}
        shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
      />
      <Action title="Paste File Here" icon={Icon.Clipboard} onAction={pasteHere} />
    </ActionPanel.Section>
  );
}

export function FolderActionPanel(props: Props) {
  return (
    <ActionPanel>
      <FolderActions {...props} />
    </ActionPanel>
  );
}
