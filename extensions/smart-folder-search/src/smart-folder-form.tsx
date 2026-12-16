import { Action, ActionPanel, Form, Icon, LocalStorage, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import {
  buildQuery,
  createSmartFolder,
  CriteriaKind,
  parseQuery,
  scopeToPath,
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

const isPathScope = (scope: string) => /^(\/|~|file:\/\/)/.test(scope);

function scopeChoice(scopes: string[]): ScopeChoice {
  if (scopes.length && scopes.every(isPathScope)) return "folders";
  return scopes.some((scope) => scope.startsWith("kMDQueryScopeHome")) ? "home" : "computer";
}

function scopeFolders(scopes: string[]): string[] {
  return scopes
    .filter(isPathScope)
    .map(scopeToPath)
    .filter((path): path is string => path !== undefined);
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((item) => b.includes(item));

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
  const initialScope = folder ? scopeChoice(folder.scopes) : "computer";
  const initialFolders = folder ? scopeFolders(folder.scopes) : [];

  const { handleSubmit, itemProps, values, setValue, setValidationError } = useForm<FormValues>({
    initialValues: {
      name: folder?.name ?? "",
      description: props.description ?? "",
      kind: initial.kind,
      value: initial.value,
      scope: initialScope,
      folders: initialFolders,
    },
    validation: {
      name: (value) => {
        const name = value?.trim() ?? "";
        if (!name) return "Name is required";
        if (/[/:]/.test(name)) return "Name cannot contain / or :";
      },
      value: FormValidation.Required,
    },
    async onSubmit(form) {
      const kind = form.kind as CriteriaKind;
      if (!buildQuery(kind, form.value)) {
        setValidationError("value", "Add at least one search term");
        return false;
      }
      if (form.scope === "folders" && form.folders.length === 0) {
        setValidationError("folders", "Choose at least one folder");
        return false;
      }
      const name = form.name.trim();
      const draft: SmartFolderDraft = { name, kind, value: form.value, scopes: scopesFor(form) };
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: folder ? "Saving smart folder" : "Creating smart folder",
      });
      try {
        if (folder) await updateSmartFolder(folder, draft);
        else await createSmartFolder(draft);
        await saveDescription(name, form.description, folder?.name);
        toast.style = Toast.Style.Success;
        toast.title = folder ? `Saved "${name}"` : `Created "${name}"`;
        props.onSaved();
        pop();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not save smart folder";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    },
  });

  function scopesFor(form: FormValues): string[] {
    const unchanged =
      folder && form.scope === initialScope && (form.scope !== "folders" || sameSet(form.folders, initialFolders));
    if (unchanged) return folder.scopes;
    if (form.scope === "home") return [homeScope];
    if (form.scope === "folders") return form.folders;
    return [computerScope];
  }

  const kind = values.kind as CriteriaKind;
  const kindInfo = kinds.find((option) => option.value === kind) ?? kinds[0];

  return (
    <Form
      navigationTitle={folder ? `Edit ${folder.name}` : "New Smart Folder"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={folder ? "Save Smart Folder" : "Create Smart Folder"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Numbers" {...itemProps.name} />
      <Form.TextField title="Description" placeholder="Shown next to the name in Raycast" {...itemProps.description} />
      <Form.Separator />
      <Form.Dropdown
        title="Find"
        {...itemProps.kind}
        onChange={(next) => {
          if ((next === "raw") !== (kind === "raw")) setValue("value", next === initial.kind ? initial.value : "");
          itemProps.kind.onChange?.(next);
        }}
      >
        {kinds.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
        ))}
      </Form.Dropdown>
      {kind === "raw" ? (
        <Form.TextArea
          title="Query"
          placeholder={kindInfo.placeholder}
          info="Spotlight query syntax, as used by mdfind"
          {...itemProps.value}
        />
      ) : (
        <Form.TextField
          title={kindInfo.title}
          placeholder={kindInfo.placeholder}
          info="Separate several with commas. Any of them matches."
          {...itemProps.value}
        />
      )}
      <Form.Dropdown title="Search" {...itemProps.scope}>
        <Form.Dropdown.Item value="computer" title="This Mac" />
        <Form.Dropdown.Item value="home" title="Home Folder" />
        <Form.Dropdown.Item value="folders" title="Specific Folders" />
      </Form.Dropdown>
      {values.scope === "folders" && (
        <Form.FilePicker
          title="Folders"
          canChooseDirectories
          canChooseFiles={false}
          allowMultipleSelection
          {...itemProps.folders}
        />
      )}
      {folder && initial.kind === "raw" && kind !== "raw" && (
        <Form.Description text="This folder used a custom query. Saving replaces it with the criteria above." />
      )}
    </Form>
  );
}
