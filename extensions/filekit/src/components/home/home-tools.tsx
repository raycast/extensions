import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import type { ReactNode } from "react";
import { newFromClipboard } from "../../lib/actions/new-from-clipboard";
import { quickNewFile } from "../../lib/actions/quick-new-file";
import type { HomeCategory } from "../../lib/home/catalog";
import { ClipboardAsView } from "../create/ClipboardAsView";
import { NewFileView } from "../create/NewFileView";
import { TemplatesView } from "../create/TemplatesView";
import { CompareSync } from "../sync/CompareSync";

/** Something only FileKit Home offers: it isn't a Raycast command, so it has no entry in root search. */
export interface HomeTool {
  name: string;
  title: string;
  description: string;
  icon: string;
  category: HomeCategory;
  /** Either a view to push or something to run. */
  view?: () => ReactNode;
  run?: () => Promise<void>;
}

function QuickNewFileForm() {
  return (
    <Form
      navigationTitle="Quick New File"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create File"
            icon={Icon.NewDocument}
            onSubmit={(v: { name: string }) => quickNewFile(v.name)}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="File Name"
        placeholder="notes.md"
        info="Created in the front Finder folder. Without a name or an extension, your defaults are used."
      />
    </Form>
  );
}

/** One-off creating and comparing, without making a workflow first. */
export const HOME_TOOLS: readonly HomeTool[] = [
  {
    name: "new-file",
    title: "New File",
    description: "Pick a file type and create it in the focused Finder folder",
    icon: "new-file.png",
    category: "Create",
    view: () => <NewFileView />,
  },
  {
    name: "quick-new-file",
    title: "Quick New File",
    description: "Type a filename such as notes.md and create it right away",
    icon: "quick-new-file.png",
    category: "Create",
    view: () => <QuickNewFileForm />,
  },
  {
    name: "new-from-clipboard",
    title: "New File from Clipboard",
    description: "Save the clipboard as a file, detecting its type",
    icon: "new-from-clipboard.png",
    category: "Create",
    run: newFromClipboard,
  },
  {
    name: "new-from-clipboard-as",
    title: "New File from Clipboard as…",
    description: "Save the clipboard as a file, choosing its type",
    icon: "new-from-clipboard-as.png",
    category: "Create",
    view: () => <ClipboardAsView />,
  },
  {
    name: "manage-templates",
    title: "Manage File Templates",
    description: "Create your own file types and starter content for New File",
    icon: "manage-templates.png",
    category: "Create",
    view: () => <TemplatesView />,
  },
  {
    name: "compare-sync",
    title: "Compare & Sync",
    description: "Compare two folders and sync them, with a preview and undo",
    icon: "compare-sync.png",
    category: "Organize",
    view: () => <CompareSync />,
  },
];
