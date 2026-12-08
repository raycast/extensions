import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { basename, dirname } from "node:path";
import { filterFiles, getSelectedFiles, PDF_EXTENSIONS, sortByName } from "./lib/finder";
import { FILE_MANAGER } from "./lib/platform";
import { runRequests } from "./lib/run";
import { merge } from "./lib/tools";

interface MergeOptions {
  generateToc: boolean;
  removeCertSign: boolean;
}

export default function Command() {
  const [files, setFiles] = useState<string[]>([]);
  const [isMerging, setIsMerging] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();

  const { isLoading: isLoadingSelection } = usePromise(() => getSelectedFiles(PDF_EXTENSIONS), [], {
    // Finder does not guarantee the selection order.
    onData: (selected) => setFiles((current) => (current.length > 0 ? current : sortByName(selected))),
  });
  const isLoading = isLoadingSelection || isMerging;

  function move(index: number, offset: number) {
    const target = index + offset;
    if (target < 0 || target >= files.length) return;
    const next = [...files];
    [next[index], next[target]] = [next[target], next[index]];
    setFiles(next);
    setSelectedId(files[index]);
  }

  function addFiles(paths: string[]) {
    setFiles((current) => [...new Set([...current, ...paths])]);
  }

  async function handleMerge(options: MergeOptions): Promise<boolean> {
    setIsMerging(true);
    try {
      return await runRequests("Merging PDFs", [merge(files, options)]);
    } finally {
      setIsMerging(false);
    }
  }

  const addAction = (
    <Action.Push
      title="Add Files"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<AddFiles onAdd={addFiles} />}
    />
  );

  return (
    <List
      filtering={false}
      isLoading={isLoading}
      selectedItemId={selectedId}
      searchBarPlaceholder="Files are merged from top to bottom"
    >
      {!isLoading && (
        <List.EmptyView
          icon={Icon.Document}
          title="No PDF to merge"
          description={`Select PDF files in ${FILE_MANAGER} or add them here.`}
          actions={<ActionPanel>{addAction}</ActionPanel>}
        />
      )}
      {files.map((file, index) => (
        <List.Item
          key={file}
          id={file}
          icon={{ fileIcon: file }}
          title={basename(file)}
          subtitle={dirname(file)}
          accessories={[{ text: String(index + 1) }]}
          actions={
            <ActionPanel>
              {!isLoading && files.length > 1 && (
                <Action.Push
                  title="Merge PDFs"
                  icon={Icon.Document}
                  target={<MergeOptionsForm count={files.length} onMerge={handleMerge} />}
                />
              )}
              <Action
                title="Move up"
                icon={Icon.ArrowUp}
                shortcut={Keyboard.Shortcut.Common.MoveUp}
                onAction={() => move(index, -1)}
              />
              <Action
                title="Move Down"
                icon={Icon.ArrowDown}
                shortcut={Keyboard.Shortcut.Common.MoveDown}
                onAction={() => move(index, 1)}
              />
              {addAction}
              <Action
                title="Remove from List"
                icon={Icon.Minus}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => setFiles(files.filter((path) => path !== file))}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function MergeOptionsForm({ count, onMerge }: { count: number; onMerge: (options: MergeOptions) => Promise<boolean> }) {
  const { pop } = useNavigation();
  const [isMerging, setIsMerging] = useState(false);
  // State updates are asynchronous, so a ref blocks a second submit fired before the rerender.
  const running = useRef(false);

  async function submit(values: MergeOptions) {
    if (running.current) return;
    running.current = true;
    setIsMerging(true);
    try {
      // The options stay on screen when the merge fails, so the user can retry.
      if (await onMerge(values)) pop();
    } finally {
      running.current = false;
      setIsMerging(false);
    }
  }

  return (
    <Form
      navigationTitle="Merge Options"
      isLoading={isMerging}
      actions={<ActionPanel>{!isMerging && <Action.SubmitForm title="Merge PDFs" onSubmit={submit} />}</ActionPanel>}
    >
      <Form.Description text={`Merge ${count} PDF files`} />
      <Form.Checkbox id="generateToc" label="Add a table of contents with the file names" defaultValue={false} />
      <Form.Checkbox id="removeCertSign" label="Remove certificate signatures" defaultValue={true} />
    </Form>
  );
}

function AddFiles({ onAdd }: { onAdd: (paths: string[]) => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ files: string[] }>({
    initialValues: { files: [] },
    validation: {
      files: (files) => (filterFiles(files ?? [], PDF_EXTENSIONS).length > 0 ? undefined : "Choose a PDF file"),
    },
    onSubmit({ files }) {
      onAdd(filterFiles(files, PDF_EXTENSIONS));
      pop();
    },
  });

  return (
    <Form
      navigationTitle="Add Files"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Files" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker title="PDF Files" canChooseDirectories={false} {...itemProps.files} />
    </Form>
  );
}
