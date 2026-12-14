import { Change, getAt, JsonObject, JsonPath } from "./config-file";

/**
 * Helpers for named entries (`mcp.servers.<name>`, `providers.<id>`, `agents.<id>`…) and ordered
 * lists (`plugins`, `permissions`, `policies`…), independent of the UI.
 */

export interface LayerData {
  id: string;
  data: JsonObject;
}

export interface EntryRow {
  name: string;
  path: JsonPath;
  value: unknown;
  /** Set in the file being edited. */
  own: boolean;
  /** For entries from another file: the layer they come from. */
  source?: string;
  disabled: boolean;
}

function asObject(value: unknown): JsonObject | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : undefined;
}

/** True when an entry is switched off (`disabled: true`, or the V1 `enabled: false`). */
export function isDisabled(value: unknown): boolean {
  const object = asObject(value);
  return Boolean(object && (object.disabled === true || object.enabled === false || object.disable === true));
}

/**
 * Entries of the map at `basePath` in this file, followed by entries only other files define.
 * Other files are searched from the highest precedence down, so the listed source is the one
 * OpenCode uses.
 */
export function listEntries(own: JsonObject, basePath: JsonPath, layers: LayerData[], ownId: string): EntryRow[] {
  const rows: EntryRow[] = [];
  const ownMap = asObject(getAt(own, basePath)) ?? {};
  for (const [name, value] of Object.entries(ownMap)) {
    rows.push({ name, path: [...basePath, name], value, own: true, disabled: isDisabled(value) });
  }
  const seen = new Set(Object.keys(ownMap));
  for (const layer of [...layers].reverse()) {
    if (layer.id === ownId) continue;
    const map = asObject(getAt(layer.data, basePath)) ?? {};
    for (const [name, value] of Object.entries(map)) {
      if (seen.has(name)) continue;
      seen.add(name);
      rows.push({ name, path: [...basePath, name], value, own: false, source: layer.id, disabled: isDisabled(value) });
    }
  }
  return rows;
}

/** Items of the list at `basePath` in other files, each tagged with its layer, in OpenCode's order. */
export function inheritedItems(
  basePath: JsonPath,
  layers: LayerData[],
  ownId: string,
): { source: string; item: unknown }[] {
  const out: { source: string; item: unknown }[] = [];
  for (const layer of layers) {
    if (layer.id === ownId) continue;
    const list = getAt(layer.data, basePath);
    if (Array.isArray(list)) for (const item of list) out.push({ source: layer.id, item });
  }
  return out;
}

export function entryNameError(name: string, existing: string[], current?: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name";
  if (trimmed !== name) return "Remove the spaces at the start or end";
  if (trimmed !== current && existing.includes(trimmed)) return "An entry with this name already exists";
  return undefined;
}

/** A free name based on `name`: `name-copy`, `name-copy-2`, … */
export function copyName(name: string, existing: string[]): string {
  const taken = new Set(existing);
  if (!taken.has(`${name}-copy`)) return `${name}-copy`;
  for (let i = 2; ; i++) if (!taken.has(`${name}-copy-${i}`)) return `${name}-copy-${i}`;
}

/** Changes that rename `<basePath>.<from>` to `<basePath>.<to>`, keeping its value. */
export function renameChanges(basePath: JsonPath, from: string, to: string, value: unknown): Change[] {
  if (from === to) return [];
  return [
    { path: [...basePath, from], value: undefined },
    { path: [...basePath, to], value },
  ];
}

/**
 * What the other files give `jsonPath`, ignoring this one: the value from the highest-precedence
 * file below it. Settings are deep-merged, so this is what removing the setting here falls back to.
 */
export function valueBelow(layers: LayerData[], ownId: string, jsonPath: JsonPath): unknown {
  let value: unknown;
  for (const layer of layers) {
    if (layer.id === ownId) break;
    const found = getAt(layer.data, jsonPath);
    if (found !== undefined) value = found;
  }
  return value;
}

/**
 * The switches another definition of an agent or command turns on: config files below this one,
 * and markdown files of this and other scopes. OpenCode deep-merges them, so a switch turned off
 * here must be written as an explicit `false` to override them. `skip` is the definition being
 * edited: this file's JSON entry, or one markdown file.
 */
export function switchesElsewhere(
  sources: {
    layers: LayerData[];
    ownId: string;
    ownData: unknown;
    markdown: { id: string; file: string; frontmatter: unknown }[];
  },
  kind: string,
  id: string,
  skip: { json?: boolean; file?: string },
): { hidden: boolean; disabled: boolean } {
  const found: unknown[] = [valueBelow(sources.layers, sources.ownId, [kind, id])];
  if (!skip.json) found.push(getAt(sources.ownData, [kind, id]));
  for (const entity of sources.markdown) {
    if (entity.id === id && entity.file !== skip.file) found.push(entity.frontmatter);
  }
  return { hidden: found.some((d) => asObject(d)?.hidden === true), disabled: found.some(isDisabled) };
}

/**
 * Changes that turn an entry on or off, using the key the entry already uses. Enabling writes an
 * explicit `disabled: false` when another file disables the entry, since removing the key would
 * bring that back. An outdated `disable` alias is removed, or it would keep the entry off.
 */
export function toggleChanges(path: JsonPath, value: unknown, disable: boolean, disabledBelow = false): Change[] {
  const object = asObject(value) ?? {};
  if ("enabled" in object && !("disabled" in object) && !("disable" in object)) {
    return [{ path: [...path, "enabled"], value: !disable }];
  }
  const changes: Change[] = [
    { path: [...path, "disabled"], value: disable ? true : disabledBelow ? false : undefined },
  ];
  if ("disable" in object) changes.push({ path: [...path, "disable"], value: undefined });
  return changes;
}

export function moveItem<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export function replaceItem<T>(list: T[], index: number, item: T | undefined): T[] {
  const next = [...list];
  if (item === undefined) next.splice(index, 1);
  else if (index >= next.length) next.push(item);
  else next[index] = item;
  return next;
}

// ---------------------------------------------------------------------------------------------
// Permission rules
// ---------------------------------------------------------------------------------------------

export interface Rule {
  action: string;
  resource: string;
  effect: string;
}

export function isRule(value: unknown): value is Rule {
  const object = asObject(value);
  return Boolean(
    object &&
    typeof object.action === "string" &&
    typeof object.resource === "string" &&
    typeof object.effect === "string",
  );
}

/** Built-in permission actions in OpenCode V2. Plugins and MCP tools can add more. */
export const PERMISSION_ACTIONS: { value: string; title: string; hint: string }[] = [
  { value: "*", title: "Everything (*)", hint: "Every tool" },
  { value: "read", title: "Read Files", hint: "File path, e.g. *.env" },
  { value: "edit", title: "Edit Files", hint: "File path, e.g. src/**" },
  { value: "glob", title: "Find Files (glob)", hint: "Glob pattern" },
  { value: "grep", title: "Search Files (grep)", hint: "Search pattern" },
  { value: "external_directory", title: "Outside the Project", hint: "Directory path" },
  { value: "shell", title: "Run Shell Commands", hint: "Command, e.g. git status *" },
  { value: "subagent", title: "Start Subagents", hint: "Agent ID" },
  { value: "skill", title: "Use Skills", hint: "Skill ID" },
  { value: "question", title: "Ask Questions", hint: "Usually *" },
  { value: "webfetch", title: "Fetch Web Pages", hint: "URL pattern" },
  { value: "websearch", title: "Search the Web", hint: "Query pattern" },
  { value: "generate_image", title: "Generate Images", hint: "Usually *" },
  { value: "execute", title: "Execute MCP Code", hint: "Usually *" },
];

export const EFFECT_TITLES: Record<string, string> = { allow: "Allow", ask: "Ask", deny: "Deny" };

export function actionTitle(action: string): string {
  return PERMISSION_ACTIONS.find((a) => a.value === action)?.title ?? action;
}

export function ruleTitle(rule: Rule): string {
  return `${EFFECT_TITLES[rule.effect] ?? rule.effect} ${actionTitle(rule.action)}`;
}
