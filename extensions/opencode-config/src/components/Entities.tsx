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
  showToast,
  Toast,
  trash,
  useNavigation,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import fs from "node:fs/promises";
import path from "node:path";
import { getAt, JsonObject, writeTextFile } from "../lib/config-file";
import { checkEntity, entityDirs, EntityKind, listEntities, modernFrontmatter } from "../lib/entities";
import {
  copyName,
  entryNameError,
  EntryRow,
  listEntries,
  renameChanges,
  switchesElsewhere,
  toggleChanges,
} from "../lib/entries";
import { buildEntityEntry, EntityFormValues, entityFields, entityFormValues } from "../lib/forms";
import { entityFilePath, entityIdError, MarkdownEntity, serializeMarkdown } from "../lib/markdown";
import { diffToChanges } from "../lib/migrations";
import { contractHome } from "../lib/paths";
import { loadExtensionSchema, writeOptions } from "../lib/raycast";
import { layerLabel, loadScopeState, Scope, ScopeState } from "../lib/scope";
import { BUILT_IN_AGENTS } from "../lib/suggestions";
import { commit } from "./commit";
import { FileActions } from "./FileActions";
import { RuleList } from "./RuleList";
import { SectionHeader } from "./SectionHeader";
import { SuggestField, UNSET } from "./SuggestField";
import { LoadErrorList } from "./LoadErrorList";

const LABELS: Record<EntityKind, { title: string; noun: string; icon: Image.ImageLike; body: string }> = {
  agents: { title: "Agents", noun: "Agent", icon: Icon.Person, body: "System Prompt" },
  commands: { title: "Commands", noun: "Command", icon: Icon.Terminal, body: "Template" },
};

const BUILT_IN_DESCRIPTIONS: Record<string, string> = {
  build: "Default agent with every tool enabled",
  plan: "Plans without editing files",
  general: "Subagent for multi-step research and tasks",
  explore: "Fast read-only subagent for exploring code",
};

interface EntitiesData {
  state: ScopeState;
  own: MarkdownEntity[];
  inherited: MarkdownEntity[];
}

async function loadEntities(scope: Scope, kind: EntityKind): Promise<EntitiesData> {
  const [state, files] = await Promise.all([loadScopeState(scope, loadExtensionSchema), listEntities(scope, kind)]);
  return { state, ...files };
}

function layerData(state: ScopeState) {
  return state.layerDocs.map(({ layer, data }) => ({ id: layer.id, data }));
}

/** Where else this entity is defined, for `switchesElsewhere`. */
function definitions(data: EntitiesData) {
  return {
    layers: layerData(data.state),
    ownId: data.state.scope.id,
    ownData: data.state.doc.data,
    markdown: [...data.own, ...data.inherited],
  };
}

/** Problems in a markdown entity, for tags and details. */
function markdownStatus(data: EntitiesData, kind: EntityKind, entity: MarkdownEntity) {
  if (entity.error) return { invalid: [`Frontmatter: ${entity.error}`], outdated: [] as string[] };
  const result = checkEntity(data.state.schema.schema, kind, entity.id, entity.frontmatter, entity.body);
  return { invalid: result.issues.map((i) => `${i.label}: ${i.message}`), outdated: result.outdated };
}

export function EntityList({
  scope,
  kind,
  keys,
  onDidChange,
}: {
  scope: Scope;
  kind: EntityKind;
  keys: string[];
  onDidChange?: () => void;
}) {
  const labels = LABELS[kind];
  const { data, isLoading, error, revalidate } = usePromise(loadEntities, [scope, kind]);
  const changed = () => {
    revalidate();
    onDidChange?.();
  };
  const readOnly = scope.readOnly;
  const state = data?.state;
  const rows = state ? listEntries(state.doc.data, [kind], layerData(state), scope.id) : [];
  const ownJson = rows.filter((r) => r.own);
  const inheritedJson = rows.filter((r) => !r.own);
  const existing = [...ownJson.map((r) => r.name), ...(data?.own.map((e) => e.id) ?? [])];
  const builtIns =
    kind === "agents" ? BUILT_IN_AGENTS.filter((id) => !ownJson.some((r) => r.name === id)) : ([] as string[]);

  const addForm = (current: EntitiesData, id?: string) => (
    <EntityForm kind={kind} scope={scope} data={current} existing={existing} presetId={id} onSaved={changed} />
  );

  const commonActions = (current: EntitiesData) => (
    <ActionPanel.Section>
      {!readOnly && (
        <Action.Push
          title={`New ${labels.noun}…`}
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={addForm(current)}
        />
      )}
      {!readOnly && (
        <Action.ShowInFinder
          title={`Show ${labels.title} Folder`}
          path={entityDirs(scope, kind)[0]}
          shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
        />
      )}
      <Action
        title="Reload"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel.Section>
  );

  function jsonItem(current: EntitiesData, row: EntryRow) {
    const entry = (row.value ?? {}) as JsonObject;
    const source = row.source ? current.state.layers.find((l) => l.id === row.source) : undefined;
    const accessories: List.Item.Accessory[] = [];
    if (row.disabled) accessories.push({ tag: { value: "Disabled", color: Color.SecondaryText } });
    if (typeof entry.mode === "string") accessories.push({ tag: entry.mode });
    if (source) accessories.push({ tag: { value: `From ${layerLabel(source)}`, color: Color.SecondaryText } });
    if (BUILT_IN_AGENTS.includes(row.name) && kind === "agents") accessories.push({ text: "Built-in override" });
    return (
      <List.Item
        key={`json:${row.own}:${row.name}`}
        icon={row.disabled ? { source: Icon.CircleDisabled, tintColor: Color.SecondaryText } : labels.icon}
        title={kind === "commands" ? `/${row.name}` : row.name}
        subtitle={typeof entry.description === "string" ? entry.description : undefined}
        accessories={accessories}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {row.own && !readOnly && (
                <Action.Push
                  title={`Edit ${labels.noun}`}
                  icon={Icon.Pencil}
                  target={
                    <EntityForm
                      kind={kind}
                      scope={scope}
                      data={current}
                      existing={existing}
                      json={{ name: row.name, value: row.value }}
                      onSaved={changed}
                    />
                  }
                />
              )}
              {row.own && !readOnly && kind === "agents" && (
                <Action
                  title={row.disabled ? "Enable" : "Disable"}
                  icon={row.disabled ? Icon.CheckCircle : Icon.CircleDisabled}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                  onAction={async () => {
                    const below = switchesElsewhere(definitions(current), kind, row.name, { json: true });
                    const changes = toggleChanges(row.path, row.value, !row.disabled, below.disabled);
                    if (await commit(scope, changes, "Saved")) changed();
                  }}
                />
              )}
              {row.own && kind === "agents" && (
                <Action.Push
                  title="Permissions"
                  icon={Icon.Shield}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                  target={
                    <RuleList
                      scope={scope}
                      path={[...row.path, "permissions"]}
                      title={`${row.name} Permissions`}
                      onDidChange={changed}
                    />
                  }
                />
              )}
              {!row.own && !readOnly && (
                <Action
                  title="Copy to This File"
                  icon={Icon.Download}
                  onAction={async () => {
                    if (await commit(scope, [{ path: row.path, value: row.value }], `Copied ${row.name}`)) changed();
                  }}
                />
              )}
            </ActionPanel.Section>
            {row.own && !readOnly && (
              <ActionPanel.Section>
                <Action
                  title="Duplicate"
                  icon={Icon.CopyClipboard}
                  shortcut={Keyboard.Shortcut.Common.Duplicate}
                  onAction={async () => {
                    const name = copyName(row.name, existing);
                    if (await commit(scope, [{ path: [kind, name], value: row.value }], `Duplicated as ${name}`)) {
                      changed();
                    }
                  }}
                />
                <Action
                  title={`Delete ${labels.noun}`}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    const ok = await confirmAlert({
                      title: `Delete ${row.name}?`,
                      message: "It's removed from this config file. A backup is saved first.",
                      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                    });
                    if (ok && (await commit(scope, [{ path: row.path, value: undefined }], `Deleted ${row.name}`))) {
                      changed();
                    }
                  }}
                />
              </ActionPanel.Section>
            )}
            {commonActions(current)}
            <FileActions scope={scope} onDidChange={changed} />
          </ActionPanel>
        }
      />
    );
  }

  function markdownItem(current: EntitiesData, entity: MarkdownEntity, inherited: boolean) {
    const status = markdownStatus(current, kind, entity);
    const fm = entity.frontmatter;
    const accessories: List.Item.Accessory[] = [];
    if (status.invalid.length) {
      accessories.push({ tag: { value: "Invalid", color: Color.Red }, tooltip: status.invalid.join("\n") });
    }
    if (status.outdated.length) {
      accessories.push({ tag: { value: "Outdated", color: Color.Orange }, tooltip: status.outdated.join(", ") });
    }
    if (fm.disabled === true) accessories.push({ tag: { value: "Disabled", color: Color.SecondaryText } });
    if (typeof fm.mode === "string") accessories.push({ tag: fm.mode });
    if (inherited) accessories.push({ tag: { value: "From Global", color: Color.SecondaryText } });
    accessories.push({ icon: Icon.Document, tooltip: contractHome(entity.file) });
    const name = typeof fm.name === "string" ? fm.name : entity.id;
    return (
      <List.Item
        key={`md:${inherited}:${entity.file}`}
        icon={labels.icon}
        title={kind === "commands" ? `/${name}` : name}
        subtitle={typeof fm.description === "string" ? fm.description : undefined}
        accessories={accessories}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              {!inherited && !readOnly && !entity.error && (
                <Action.Push
                  title={`Edit ${labels.noun}`}
                  icon={Icon.Pencil}
                  target={
                    <EntityForm
                      kind={kind}
                      scope={scope}
                      data={current}
                      existing={existing}
                      markdown={entity}
                      onSaved={changed}
                    />
                  }
                />
              )}
              <Action.Open title="Open File" icon={Icon.Document} target={entity.file} />
              <Action.OpenWith path={entity.file} shortcut={Keyboard.Shortcut.Common.OpenWith} />
              <Action.ShowInFinder path={entity.file} />
              <Action.CopyToClipboard
                title="Copy File Path"
                content={entity.file}
                shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
              />
            </ActionPanel.Section>
            {!inherited && !readOnly && (
              <ActionPanel.Section>
                <Action
                  title="Move to Trash"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={async () => {
                    const ok = await confirmAlert({
                      title: `Move ${path.basename(entity.file)} to Trash?`,
                      primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
                    });
                    if (!ok) return;
                    await trash(entity.file);
                    await showToast({ style: Toast.Style.Success, title: `Moved ${entity.id} to Trash` });
                    changed();
                  }}
                />
              </ActionPanel.Section>
            )}
            {commonActions(current)}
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
      navigationTitle={readOnly ? `${labels.title} (Read-only)` : labels.title}
      searchBarPlaceholder={`Search ${labels.title.toLowerCase()}`}
    >
      {data && (
        <>
          <SectionHeader state={data.state} title={labels.title} keys={keys} changed={changed} />
          <List.Section title="In This Config File" subtitle={ownJson.length ? String(ownJson.length) : undefined}>
            {ownJson.map((row) => jsonItem(data, row))}
          </List.Section>
          <List.Section title="Markdown Files" subtitle={contractHome(entityDirs(scope, kind)[0])}>
            {data.own.map((entity) => markdownItem(data, entity, false))}
          </List.Section>
          {builtIns.length > 0 && (
            <List.Section title="Built-in">
              {builtIns.map((id) => (
                <List.Item
                  key={`builtin:${id}`}
                  icon={{ source: labels.icon as Icon, tintColor: Color.SecondaryText }}
                  title={id}
                  subtitle={BUILT_IN_DESCRIPTIONS[id]}
                  accessories={[{ text: "Built-in" }]}
                  actions={
                    <ActionPanel>
                      {!readOnly && <Action.Push title="Customize…" icon={Icon.Pencil} target={addForm(data, id)} />}
                      {!readOnly && (
                        <Action
                          title="Disable"
                          icon={Icon.CircleDisabled}
                          onAction={async () => {
                            if (
                              await commit(scope, [{ path: [kind, id, "disabled"], value: true }], `${id} disabled`)
                            ) {
                              changed();
                            }
                          }}
                        />
                      )}
                      {commonActions(data)}
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
          {(inheritedJson.length > 0 || data.inherited.length > 0) && (
            <List.Section title="From Other Files">
              {inheritedJson.map((row) => jsonItem(data, row))}
              {data.inherited.map((entity) => markdownItem(data, entity, true))}
            </List.Section>
          )}
          {!readOnly && (
            <List.Section>
              <List.Item
                icon={Icon.Plus}
                title={`New ${labels.noun}…`}
                actions={
                  <ActionPanel>
                    <Action.Push title={`New ${labels.noun}…`} icon={Icon.Plus} target={addForm(data)} />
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

type SaveTarget = "json" | "markdown";
type EntityFields = EntityFormValues & { id: string; target: SaveTarget };

export function EntityForm({
  kind,
  scope,
  data,
  existing,
  json,
  markdown,
  presetId,
  onSaved,
}: {
  kind: EntityKind;
  scope: Scope;
  data: EntitiesData;
  existing: string[];
  /** Editing a config entry. */
  json?: { name: string; value: unknown };
  /** Editing a markdown file. */
  markdown?: MarkdownEntity;
  /** New entity with this ID (customizing a built-in). */
  presetId?: string;
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const labels = LABELS[kind];
  const editing = json?.name ?? markdown?.id;
  const previous = markdown ? markdown.frontmatter : json?.value;
  const cleanId = (id: string) => id.trim().replace(/^\//, "");
  const { handleSubmit, itemProps, values, setValue, setValidationError } = useForm<EntityFields>({
    initialValues: {
      ...(markdown ? entityFormValues(kind, markdown.frontmatter, markdown.body) : entityFormValues(kind, json?.value)),
      id: editing ?? presetId ?? "",
      target: markdown ? "markdown" : json || presetId ? "json" : "markdown",
    },
    validation: {
      id: (v: string | undefined): string | undefined => {
        const id = cleanId(v ?? "");
        return entryNameError(id, existing, editing) ?? (values.target === "markdown" ? entityIdError(id) : undefined);
      },
    },
    async onSubmit(): Promise<boolean | void> {
      // The hook's values, not the submitted ones: fields that aren't shown aren't submitted.
      const finalId = cleanId(values.id);
      const below = switchesElsewhere(definitions(data), kind, finalId, {
        json: values.target === "json",
        file: values.target === "markdown" ? markdown?.file : undefined,
      });
      const { fields, errors } = entityFields(kind, values, previous, below);
      if (Object.keys(errors).length > 0) {
        for (const [key, error] of Object.entries(errors)) setValidationError(key as keyof EntityFields, error);
        return false;
      }
      const ok = values.target === "markdown" ? await saveMarkdown(finalId, fields) : await saveJson(finalId, fields);
      if (!ok) return false;
      onSaved();
      pop();
    },
  });

  async function saveMarkdown(finalId: string, fields: JsonObject): Promise<boolean> {
    // V1 keys (permission, tools, maxSteps…) are converted, or V2 would reject the file.
    const original = markdown?.frontmatter ?? {};
    const modern = modernFrontmatter(kind, original);
    const merged = Object.fromEntries(
      Object.entries({ ...modern, ...fields }).filter(([key, v]) => v !== undefined && key !== "name"),
    );
    const check = checkEntity(data.state.schema.schema, kind, finalId, merged, values.body);
    if (check.issues.length > 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Not saved: OpenCode would reject this",
        message: check.issues.map((i) => `${i.label}: ${i.message}`).join("\n"),
      });
      return false;
    }
    const dir = markdown?.root ?? entityDirs(scope, kind)[0];
    const file = markdown && finalId === markdown.id ? markdown.file : entityFilePath(dir, finalId);
    if (file !== markdown?.file) {
      const exists = await fs.stat(file).then(
        () => true,
        () => false,
      );
      if (exists) {
        setValidationError("id", `${contractHome(file)} already exists`);
        return false;
      }
    }
    const previousText = markdown ? await fs.readFile(markdown.file, "utf8") : undefined;
    // Only what changed is written, so the other keys keep their place and comments.
    const frontmatter: JsonObject = {};
    for (const key of Object.keys(original)) if (!(key in modern)) frontmatter[key] = undefined;
    for (const [key, value] of Object.entries(modern)) {
      if (JSON.stringify(original[key]) !== JSON.stringify(value)) frontmatter[key] = value;
    }
    Object.assign(frontmatter, fields, {
      // Frontmatter `name` would override the ID taken from the file path; keep it only if unchanged.
      name: markdown && finalId !== markdown.id ? undefined : original.name,
    });
    await writeTextFile(file, serializeMarkdown(frontmatter, values.body, previousText), writeOptions());
    if (markdown && file !== markdown.file) await trash(markdown.file);
    await showToast({ style: Toast.Style.Success, title: `Saved ${contractHome(file)}` });
    return true;
  }

  async function saveJson(finalId: string, fields: JsonObject): Promise<boolean> {
    const previousEntry = json?.value && typeof json.value === "object" ? (json.value as JsonObject) : undefined;
    const entry = buildEntityEntry(kind, previousEntry && modernFrontmatter(kind, previousEntry), fields, values.body);
    const base = [kind];
    const changes =
      json && json.name !== finalId
        ? renameChanges(base, json.name, finalId, entry)
        : json
          ? diffToChanges(json.value, entry, [...base, finalId])
          : [{ path: [...base, finalId], value: entry }];
    return commit(scope, changes, json ? `Saved ${finalId}` : `Added ${finalId}`);
  }

  const modelIsObject = getAt(previous, ["model"]) !== undefined && typeof getAt(previous, ["model"]) !== "string";

  return (
    <Form
      navigationTitle={editing ? `Edit ${editing}` : presetId ? `Customize ${presetId}` : `New ${labels.noun}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={`Save ${labels.noun}`} icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title={kind === "commands" ? "Command Name" : "Agent ID"}
        placeholder={kind === "commands" ? "review" : "reviewer"}
        {...itemProps.id}
        info={
          kind === "commands"
            ? "Run it in OpenCode as /<name>. Slashes create sub-folders, e.g. team/review."
            : "Use a built-in ID (build, plan, general, explore) to change a built-in agent."
        }
      />
      {!json && !markdown && (
        <Form.Dropdown
          id="target"
          title="Save In"
          value={values.target}
          onChange={(v) => setValue("target", v as SaveTarget)}
        >
          <Form.Dropdown.Item
            title={`Markdown File (${contractHome(entityDirs(scope, kind)[0])}/…)`}
            value="markdown"
            icon={Icon.Document}
          />
          <Form.Dropdown.Item title="This Config File" value="json" icon={Icon.Code} />
        </Form.Dropdown>
      )}
      <Form.TextField title="Description" placeholder="What it does and when to use it" {...itemProps.description} />
      {kind === "agents" && (
        <Form.Dropdown title="Mode" {...itemProps.mode}>
          <Form.Dropdown.Item title="Not Set" value="" />
          <Form.Dropdown.Item title="Primary (Switch to It with Tab)" value="primary" />
          <Form.Dropdown.Item title="Subagent (Called by Other Agents)" value="subagent" />
          <Form.Dropdown.Item title="Both" value="all" />
        </Form.Dropdown>
      )}
      {kind === "commands" && (
        <SuggestField
          id="agent"
          title="Agent"
          kind="agent"
          scope={scope}
          value={values.agent || UNSET}
          error={itemProps.agent.error}
          unsetTitle="Current Agent"
          onChange={(v) => setValue("agent", v === UNSET ? "" : v)}
        />
      )}
      {modelIsObject ? (
        <Form.Description title="Model" text="Set as an object. Edit it in the file to change it." />
      ) : (
        <SuggestField
          id="model"
          title="Model"
          kind="model"
          scope={scope}
          value={values.model || UNSET}
          error={itemProps.model.error}
          unsetTitle={kind === "commands" ? "Agent's or Session's Model" : "Default Model"}
          info="provider/model, optionally with #variant."
          onChange={(v) => setValue("model", v === UNSET ? "" : v)}
        />
      )}
      {kind === "commands" && (
        <Form.Dropdown title="Run As" {...itemProps.subagent}>
          <Form.Dropdown.Item title="Depends on the Agent" value="" />
          <Form.Dropdown.Item title="Background Subagent" value="true" />
          <Form.Dropdown.Item title="Current Session" value="false" />
        </Form.Dropdown>
      )}
      {kind === "agents" && (
        <>
          <Form.TextField title="Max Steps" placeholder="No limit" {...itemProps.steps} />
          <Form.TextField title="Color" placeholder="#ff6b6b" {...itemProps.color} />
          <Form.Checkbox label="Hidden from the agent list" {...itemProps.hidden} />
          <Form.Checkbox label="Disabled" {...itemProps.disabled} />
        </>
      )}
      <Form.TextArea
        title={labels.body}
        placeholder={
          kind === "commands"
            ? "Review the changes in $ARGUMENTS and list problems."
            : "You are a careful code reviewer…"
        }
        info={
          kind === "commands"
            ? "$ARGUMENTS is replaced by everything after the command; $1, $2… by single arguments; !`cmd` by command output."
            : "Leave empty to keep the built-in prompt."
        }
        enableMarkdown={false}
        {...itemProps.body}
      />
    </Form>
  );
}
