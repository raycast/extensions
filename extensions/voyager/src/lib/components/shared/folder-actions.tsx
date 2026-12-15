import { Action, ActionPanel, Clipboard, Form, Icon, showToast, Toast, trash, useNavigation } from "@raycast/api";
import { useState } from "react";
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
  const [error, setError] = useState<string>();
  const perform = useFileOperation(onMutated, pop);
  async function submit({ name }: { name: string }) {
    if (!validItemName(name)) {
      setError("Enter a folder name without slashes or colons.");
      return;
    }
    await perform("create", () => createFolder(directory, name));
  }
  return (
    <Form
      navigationTitle="New Folder"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Folder" icon={Icon.Folder} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Folder Name" autoFocus error={error} onChange={() => setError(undefined)} />
      <Form.Description title="Location" text={directory.path} />
    </Form>
  );
}

/** These actions apply to the displayed folder, including when there is no selected row. */
export function FolderActions({ directory, onMutated }: Props) {
  const perform = useFileOperation(onMutated);
  async function pasteHere() {
    const contents = await Clipboard.read().catch(() => undefined);
    const path = clipboardFilePath(contents?.file);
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
