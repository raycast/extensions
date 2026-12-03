import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useState } from "react";
import { basename, dirname } from "node:path";
import { filterFiles, getSelectedFiles, PDF_EXTENSIONS, sortByName } from "./lib/finder";
import { runRequests } from "./lib/run";
import { merge } from "./lib/tools";

interface MergeOptions {
  generateToc: boolean;
  removeCertSign: boolean;
}

export default function Command() {
  const [files, setFiles] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>();

  useEffect(() => {
    async function loadSelection() {
      const selected = await getSelectedFiles(PDF_EXTENSIONS);
      // Finder does not guarantee the selection order.
      setFiles(sortByName(selected));
      setIsLoading(false);
    }
    loadSelection();
  }, []);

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

  async function handleMerge(options: MergeOptions) {
    setIsLoading(true);
    try {
      await runRequests("Merging PDFs", [merge(files, options)]);
    } finally {
      setIsLoading(false);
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
          description="Select PDF files in Finder or add them here."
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
                shortcut={{ modifiers: ["cmd", "opt"], key: "arrowUp" }}
                onAction={() => move(index, -1)}
              />
              <Action
                title="Move Down"
                icon={Icon.ArrowDown}
                shortcut={{ modifiers: ["cmd", "opt"], key: "arrowDown" }}
                onAction={() => move(index, 1)}
              />
              {addAction}
              <Action
                title="Remove from List"
                icon={Icon.Minus}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => setFiles(files.filter((path) => path !== file))}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function MergeOptionsForm({ count, onMerge }: { count: number; onMerge: (options: MergeOptions) => Promise<void> }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Merge Options"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Merge PDFs"
            onSubmit={async (values: MergeOptions) => {
              pop();
              await onMerge(values);
            }}
          />
        </ActionPanel>
      }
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
