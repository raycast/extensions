import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Image,
  Keyboard,
  List,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactNode, useState } from "react";
import type { JsonPath } from "../lib/config-file";
import {
  copyName,
  EntryRow,
  entryNameError,
  isDisabled,
  listEntries,
  renameChanges,
  toggleChanges,
  valueBelow,
} from "../lib/entries";
import { loadExtensionSchema } from "../lib/raycast";
import { branchChoices, childSchema, resolveRef, RootSchema, schemaAt, SchemaNode, skeletonFor } from "../lib/schema";
import { layerLabel, loadScopeState, Scope, ScopeState } from "../lib/scope";
import { editorFor, humanizeKey, previewValue, toJsonText } from "../lib/values";
import { commit } from "./commit";
import { FieldForm } from "./FieldForm";
import { FileActions } from "./FileActions";
import { isNested, nestedView } from "./routes";
import { UNSET } from "./SuggestField";
import { containsSecret } from "../lib/secrets";
import { LoadErrorList } from "./LoadErrorList";

export interface EntryFormArgs {
  state: ScopeState;
  /** Existing entry name when editing; undefined when adding. */
  name?: string;
  value?: unknown;
  existing: string[];
  onSaved: () => void;
}

export interface EntryListProps {
  scope: Scope;
  path: JsonPath;
  title: string;
  /** Singular noun for actions, e.g. "Server". */
  noun?: string;
  icon?: Image.ImageLike;
  /** Dedicated add/edit form. Without it, entries open as nested settings. */
  renderForm?: (args: EntryFormArgs) => ReactNode;
  /** Text shown under each entry's name. */
  describe?: (value: unknown) => string | undefined;
  /** Names offered when adding an entry (e.g. built-in formatters). */
  nameSuggestions?: string[];
  /** Extra items shown above the entries (e.g. other settings of the section). */
  header?: (state: ScopeState, changed: () => void) => ReactNode;
  /** Extra actions for each entry. */
  extraActions?: (row: EntryRow, state: ScopeState, changed: () => void) => ReactNode;
  onDidChange?: () => void;
}

function entryNode(state: ScopeState, path: JsonPath): SchemaNode | undefined {
  const schema = state.schema.schema;
  const container = schemaAt(schema, path, state.doc.data) ?? schemaAt(schema, path);
  return childSchema(schema, container, "__entry__");
}

function defaultDescribe(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const object = value as Record<string, unknown>;
    for (const key of ["description", "name", "url", "repository", "path", "package", "type"]) {
      if (typeof object[key] === "string") return object[key] as string;
    }
  }
  return previewValue(value);
}

export function EntryList(props: EntryListProps) {
  const { scope, path, title, noun = "Entry", renderForm, describe = defaultDescribe, onDidChange } = props;
  const { data: state, isLoading, error, revalidate } = usePromise(loadScopeState, [scope, loadExtensionSchema]);
  const changed = () => {
    revalidate();
    onDidChange?.();
  };
  const readOnly = scope.readOnly;
  const rows = state
    ? listEntries(
        state.doc.data,
        path,
        state.layerDocs.map(({ layer, data }) => ({ id: layer.id, data })),
        scope.id,
      )
    : [];
  const ownNames = rows.filter((r) => r.own).map((r) => r.name);
  const own = rows.filter((r) => r.own);
  const inherited = rows.filter((r) => !r.own);

  function addTarget(current: ScopeState) {
    const args = { state: current, existing: ownNames, onSaved: changed };
    return renderForm ? (
      renderForm(args)
    ) : (
      <AddEntryForm
        state={current}
        path={path}
        noun={noun}
        existing={ownNames}
        suggestions={props.nameSuggestions}
        onSaved={changed}
      />
    );
  }

  function openTarget(current: ScopeState, row: EntryRow): ReactNode {
    if (renderForm && row.own) {
      return renderForm({ state: current, name: row.name, value: row.value, existing: ownNames, onSaved: changed });
    }
    const schema = current.schema.schema;
    const node = schemaAt(schema, row.path, current.doc.data) ?? entryNode(current, path);
    if (!node) return undefined;
    const editor = editorFor(schema, node, row.value);
    if (isNested(editor)) return nestedView(scope, row.path, editor, row.name, changed);
    if (!row.own) return undefined;
    return (
      <FieldForm scope={scope} path={row.path} editor={editor} value={row.value} title={row.name} onSaved={changed} />
    );
  }

  async function remove(row: EntryRow) {
    const confirmed = await confirmAlert({
      title: `Delete ${row.name}?`,
      message: "It's removed from this file. A backup is saved first.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed && (await commit(scope, [{ path: row.path, value: undefined }], `Deleted ${row.name}`))) changed();
  }

  async function duplicate(row: EntryRow) {
    const name = copyName(row.name, ownNames);
    if (await commit(scope, [{ path: [...path, name], value: row.value }], `Duplicated as ${name}`)) changed();
  }

  async function copyHere(row: EntryRow) {
    if (await commit(scope, [{ path: row.path, value: row.value }], `Copied ${row.name} to this file`)) changed();
  }

  async function toggle(row: EntryRow) {
    const disable = !row.disabled;
    const layers = state?.layerDocs.map(({ layer, data }) => ({ id: layer.id, data })) ?? [];
    const disabledBelow = isDisabled(valueBelow(layers, scope.id, row.path));
    if (
      await commit(
        scope,
        toggleChanges(row.path, row.value, disable, disabledBelow),
        `${row.name} ${disable ? "disabled" : "enabled"}`,
      )
    ) {
      changed();
    }
  }

  function canToggle(current: ScopeState, row: EntryRow): boolean {
    if (!row.value || typeof row.value !== "object" || Array.isArray(row.value)) return false;
    const node = schemaAt(current.schema.schema, row.path, current.doc.data);
    const props = resolveRef(current.schema.schema, node)?.properties ?? {};
    return "disabled" in props || "enabled" in (row.value as object);
  }

  function renderRow(current: ScopeState, row: EntryRow) {
    const source = row.source ? current.layers.find((l) => l.id === row.source) : undefined;
    const target = openTarget(current, row);
    const accessories: List.Item.Accessory[] = [];
    if (row.disabled) accessories.push({ tag: { value: "Disabled", color: Color.SecondaryText } });
    if (source) accessories.push({ tag: { value: `From ${layerLabel(source)}`, color: Color.SecondaryText } });
    const icon: Image.ImageLike = row.disabled
      ? { source: Icon.CircleDisabled, tintColor: Color.SecondaryText }
      : (props.icon ?? Icon.Dot);
    return (
      <List.Item
        key={`${row.own ? "own" : "inherited"}:${row.name}`}
        icon={icon}
        title={row.name}
        subtitle={describe(row.value)}
        keywords={[describe(row.value) ?? ""]}
        accessories={accessories}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {target && (
                <Action.Push
                  title={row.own && !readOnly ? `Edit ${noun}` : `View ${noun}`}
                  icon={row.own && !readOnly ? Icon.Pencil : Icon.Eye}
                  target={target}
                />
              )}
              {!readOnly && row.own && canToggle(current, row) && (
                <Action
                  title={row.disabled ? "Enable" : "Disable"}
                  icon={row.disabled ? Icon.CheckCircle : Icon.CircleDisabled}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                  onAction={() => toggle(row)}
                />
              )}
              {!readOnly && !row.own && (
                <Action title="Copy to This File" icon={Icon.Download} onAction={() => copyHere(row)} />
              )}
              {props.extraActions?.(row, current, changed)}
            </ActionPanel.Section>
            {!readOnly && row.own && (
              <ActionPanel.Section>
                <Action.Push
                  title="Rename…"
                  icon={Icon.Text}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<RenameEntryForm scope={scope} path={path} row={row} existing={ownNames} onSaved={changed} />}
                />
                <Action
                  title="Duplicate"
                  icon={Icon.CopyClipboard}
                  shortcut={Keyboard.Shortcut.Common.Duplicate}
                  onAction={() => duplicate(row)}
                />
                <Action
                  title={`Delete ${noun}`}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(row)}
                />
              </ActionPanel.Section>
            )}
            <ActionPanel.Section>
              {!readOnly && (
                <Action.Push
                  title={`Add ${noun}…`}
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={addTarget(current)}
                />
              )}
              <Action.CopyToClipboard
                title="Copy as JSON"
                content={toJsonText({ [row.name]: row.value })}
                concealed={containsSecret(row.value, row.path)}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              <Action
                title="Reload"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel.Section>
            <FileActions scope={scope} onDidChange={changed} />
          </ActionPanel>
        }
      />
    );
  }

  if (error) {
    return <LoadErrorList error={error} isLoading={isLoading} title="Couldn't Read This Config" onRetry={revalidate} />;
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={readOnly ? `${title} (Read-only)` : title}
      searchBarPlaceholder={`Search ${title}`}
    >
      {state?.doc.errors.length ? (
        <List.EmptyView
          icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
          title="This file has syntax errors"
          description="Open it in an editor and fix them first."
        />
      ) : (
        <List.EmptyView
          icon={props.icon ?? Icon.List}
          title={`No ${title}`}
          description={readOnly ? undefined : `Press ⌘N to add one.`}
          actions={
            state && !readOnly ? (
              <ActionPanel>
                <Action.Push
                  title={`Add ${noun}…`}
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={addTarget(state)}
                />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
      {state && !state.doc.errors.length && (
        <>
          {props.header?.(state, changed)}
          <List.Section title="In This File" subtitle={own.length ? String(own.length) : undefined}>
            {own.map((row) => renderRow(state, row))}
          </List.Section>
          {inherited.length > 0 && (
            <List.Section title="From Other Files" subtitle={String(inherited.length)}>
              {inherited.map((row) => renderRow(state, row))}
            </List.Section>
          )}
          {!readOnly && (own.length > 0 || inherited.length > 0 || props.header) && (
            <List.Section>
              <List.Item
                icon={Icon.Plus}
                title={`Add ${noun}…`}
                actions={
                  <ActionPanel>
                    <Action.Push title={`Add ${noun}…`} icon={Icon.Plus} target={addTarget(state)} />
                  </ActionPanel>
                }
              />
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}

// ---------------------------------------------------------------------------------------------

function RenameEntryForm({
  scope,
  path,
  row,
  existing,
  onSaved,
}: {
  scope: Scope;
  path: JsonPath;
  row: EntryRow;
  existing: string[];
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const [name, setName] = useState(row.name);
  const [error, setError] = useState<string | undefined>();
  async function submit() {
    const problem = entryNameError(name, existing, row.name);
    if (problem) return setError(problem);
    if (await commit(scope, renameChanges(path, row.name, name, row.value), `Renamed to ${name}`)) {
      onSaved();
      pop();
    }
  }
  return (
    <Form
      navigationTitle={`Rename ${row.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename" icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder={row.name}
        value={name}
        error={error}
        onChange={(v) => {
          setName(v);
          setError(undefined);
        }}
      />
      <Form.Description text="Comments inside the entry are not kept when renaming." />
    </Form>
  );
}

/**
 * Add an entry to any map: pick a name (with suggestions), pick its shape when the schema allows
 * several, and start from the smallest valid value.
 */
export function AddEntryForm({
  state,
  path,
  noun,
  existing,
  suggestions,
  onSaved,
}: {
  state: ScopeState;
  path: JsonPath;
  noun: string;
  existing: string[];
  suggestions?: string[];
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const schema: RootSchema = state.schema.schema;
  const node = entryNode(state, path);
  const choices = branchChoices(schema, node);
  const [name, setName] = useState(suggestions?.length ? UNSET : "");
  const [search, setSearch] = useState("");
  const [branch, setBranch] = useState("0");
  const chosen = choices[Number(branch)]?.node ?? node;
  const [jsonText, setJsonText] = useState(() => toJsonText(skeletonFor(schema, chosen) ?? {}));
  const [nameError, setNameError] = useState<string | undefined>();
  const [jsonError, setJsonError] = useState<string | undefined>();

  const onBranch = (next: string) => {
    setBranch(next);
    setJsonText(toJsonText(skeletonFor(schema, choices[Number(next)]?.node) ?? {}));
  };

  async function submit() {
    const finalName = name === UNSET ? "" : name;
    const problem = entryNameError(finalName, existing);
    if (problem) return setNameError(problem);
    let value: unknown;
    try {
      value = jsonText.trim() ? JSON.parse(jsonText) : {};
    } catch (error) {
      return setJsonError(`Invalid JSON: ${(error as Error).message}`);
    }
    if (await commit(state.scope, [{ path: [...path, finalName], value }], `Added ${finalName}`)) {
      onSaved();
      pop();
    }
  }

  const typed = search.trim();
  return (
    <Form
      navigationTitle={`Add ${noun}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={`Add ${noun}`} icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Setting" text={path.join(".")} />
      {suggestions?.length ? (
        <Form.Dropdown
          id="name"
          title="Name"
          value={name}
          error={nameError}
          filtering
          onSearchTextChange={setSearch}
          placeholder="Search or type a name"
          onChange={(v) => {
            setName(v);
            setNameError(undefined);
          }}
        >
          <Form.Dropdown.Item title="Choose…" value={UNSET} />
          {typed && !suggestions.includes(typed) && (
            <Form.Dropdown.Item title={`Use "${typed}"`} value={typed} icon={Icon.Plus} />
          )}
          {name !== UNSET && !suggestions.includes(name) && name !== typed && (
            <Form.Dropdown.Item title={name} value={name} />
          )}
          {suggestions
            .filter((s) => !existing.includes(s))
            .map((s) => (
              <Form.Dropdown.Item key={s} title={s} value={s} />
            ))}
        </Form.Dropdown>
      ) : (
        <Form.TextField
          id="name"
          title="Name"
          placeholder={`${humanizeKey(noun).toLowerCase()} name`}
          value={name}
          error={nameError}
          onChange={(v) => {
            setName(v);
            setNameError(undefined);
          }}
        />
      )}
      {choices.length > 1 && (
        <Form.Dropdown id="branch" title="Kind" value={branch} onChange={onBranch}>
          {choices.map((choice, i) => (
            <Form.Dropdown.Item key={i} title={choice.label} value={String(i)} />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextArea
        id="value"
        title="Value"
        placeholder='{ "key": "value" }'
        value={jsonText}
        error={jsonError}
        enableMarkdown={false}
        onChange={(v) => {
          setJsonText(v);
          setJsonError(undefined);
        }}
        info="Start values as JSON. After adding, open the entry to edit each setting with a form."
      />
      {node && resolveRef(schema, node)?.description && (
        <Form.Description title="About" text={resolveRef(schema, node)?.description ?? ""} />
      )}
    </Form>
  );
}
