import { Action, ActionPanel, Form, Icon, LocalStorage, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";
import {
  buildQuery,
  createSmartFolder,
  CriteriaKind,
  parseQuery,
  SmartFolder,
  SmartFolderDraft,
  updateSmartFolder,
} from "./smart-folders";

const descriptionKey = (name: string) => `description:${name}`;

export async function loadDescriptions(): Promise<Record<string, string>> {
  const items = await LocalStorage.allItems<Record<string, string>>();
  return Object.fromEntries(
    Object.entries(items)
      .filter(([key]) => key.startsWith("description:"))
      .map(([key, value]) => [key.slice("description:".length), value]),
  );
}

export async function saveDescription(name: string, description: string, previousName?: string) {
  if (previousName && previousName !== name) await LocalStorage.removeItem(descriptionKey(previousName));
  if (description.trim()) await LocalStorage.setItem(descriptionKey(name), description.trim());
  else await LocalStorage.removeItem(descriptionKey(name));
}

export const removeDescription = (name: string) => LocalStorage.removeItem(descriptionKey(name));

const kinds: { value: CriteriaKind; title: string; placeholder: string }[] = [
  { value: "extensions", title: "File Extensions", placeholder: "numbers, xls, xlsx" },
  { value: "name", title: "Name Contains", placeholder: "invoice, receipt" },
  { value: "text", title: "Matching Text", placeholder: "stl" },
  { value: "tags", title: "Tags", placeholder: "Clients, Red" },
  { value: "raw", title: "Raw Spotlight Query", placeholder: '(_kMDItemFileName = "*.pdf"c)' },
];

const computerScope = "kMDQueryScopeComputer";
const homeScope = "kMDQueryScopeHome";
type ScopeChoice = "computer" | "home" | "folders";

function scopeChoice(scopes: string[]): ScopeChoice {
  if (scopes.length && scopes.every((scope) => scope.startsWith("/"))) return "folders";
  return scopes.some((scope) => scope.startsWith("kMDQueryScopeHome")) ? "home" : "computer";
}

interface FormValues {
  name: string;
  description: string;
  kind: string;
  value: string;
  scope: string;
  folders: string[];
}

export function SmartFolderForm(props: { folder?: SmartFolder; description?: string; onSaved: () => void }) {
  const { folder } = props;
  const { pop } = useNavigation();
  const initial = folder ? parseQuery(folder.query) : { kind: "extensions" as CriteriaKind, value: "" };
  const [kind, setKind] = useState<CriteriaKind>(initial.kind);
  const [scope, setScope] = useState<ScopeChoice>(folder ? scopeChoice(folder.scopes) : "computer");
  const [nameError, setNameError] = useState<string>();
  const [valueError, setValueError] = useState<string>();
  const kindInfo = kinds.find((option) => option.value === kind) ?? kinds[0];

  async function submit(values: FormValues) {
    const name = values.name.trim();
    if (!name || /[/:]/.test(name)) {
      setNameError(name ? "Name cannot contain / or :" : "Name is required");
      return false;
    }
    if (!buildQuery(kind, values.value)) {
      setValueError("Add at least one search term");
      return false;
    }
    if (scope === "folders" && values.folders.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "Choose at least one folder" });
      return false;
    }
    const scopes = scope === "computer" ? [computerScope] : scope === "home" ? [homeScope] : values.folders;
    const draft: SmartFolderDraft = { name, kind, value: values.value, scopes };
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: folder ? "Saving smart folder" : "Creating smart folder",
    });
    try {
      if (folder) await updateSmartFolder(folder, draft);
      else await createSmartFolder(draft);
      await saveDescription(name, values.description, folder?.name);
      toast.style = Toast.Style.Success;
      toast.title = folder ? `Saved "${name}"` : `Created "${name}"`;
      props.onSaved();
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not save smart folder";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <Form
      navigationTitle={folder ? `Edit ${folder.name}` : "New Smart Folder"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={folder ? "Save Smart Folder" : "Create Smart Folder"}
            icon={Icon.Check}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Numbers"
        defaultValue={folder?.name}
        error={nameError}
        onChange={() => setNameError(undefined)}
      />
      <Form.TextField
        id="description"
        title="Description"
        placeholder="Shown next to the name in Raycast"
        defaultValue={props.description}
      />
      <Form.Separator />
      <Form.Dropdown id="kind" title="Find" value={kind} onChange={(value) => setKind(value as CriteriaKind)}>
        {kinds.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
        ))}
      </Form.Dropdown>
      {kind === "raw" ? (
        <Form.TextArea
          id="value"
          title="Query"
          placeholder={kindInfo.placeholder}
          defaultValue={initial.value}
          error={valueError}
          onChange={() => setValueError(undefined)}
          info="Spotlight query syntax, as used by mdfind"
        />
      ) : (
        <Form.TextField
          id="value"
          title={kindInfo.title}
          placeholder={kindInfo.placeholder}
          defaultValue={initial.kind === "raw" ? "" : initial.value}
          error={valueError}
          onChange={() => setValueError(undefined)}
          info="Separate several with commas. Any of them matches."
        />
      )}
      <Form.Dropdown id="scope" title="Search" value={scope} onChange={(value) => setScope(value as ScopeChoice)}>
        <Form.Dropdown.Item value="computer" title="This Mac" />
        <Form.Dropdown.Item value="home" title="Home Folder" />
        <Form.Dropdown.Item value="folders" title="Specific Folders" />
      </Form.Dropdown>
      {scope === "folders" && (
        <Form.FilePicker
          id="folders"
          title="Folders"
          canChooseDirectories
          canChooseFiles={false}
          allowMultipleSelection
          defaultValue={folder?.scopes.filter((path) => path.startsWith("/"))}
        />
      )}
      {folder && initial.kind === "raw" && kind !== "raw" && (
        <Form.Description text="This folder used a custom query. Saving replaces it with the criteria above." />
      )}
    </Form>
  );
}
