import { getAt, JsonObject, JsonPath } from "./config-file";
import { MergeResult, winningLayer } from "./merge";
import {
  DeprecatedUsage,
  fieldInfo,
  FieldInfo,
  findDeprecated,
  resolveRef,
  RootSchema,
  schemaAt,
  SchemaNode,
} from "./schema";
import { Editor, editorFor } from "./values";

/** One row in a settings list: a property of the object at `basePath`. */
export interface FieldRow {
  key: string;
  path: JsonPath;
  node: SchemaNode;
  info: FieldInfo;
  editor: Editor;
  /** Value set in this file. */
  value: unknown;
  /** Value OpenCode actually uses after combining all layers. */
  effective: unknown;
  /** Layer id the effective value comes from. */
  source?: string;
  outdated?: DeprecatedUsage;
  /** Set in the file but not described by the schema (typo or removed setting). */
  unknown: boolean;
}

/** The object schema whose properties are listed at `basePath`. */
export function objectNodeAt(schema: RootSchema, data: JsonObject, basePath: JsonPath): SchemaNode | undefined {
  if (basePath.length === 0) return schema;
  const node = schemaAt(schema, basePath, data);
  if (!node) return undefined;
  const editor = editorFor(schema, node, getAt(data, basePath));
  return editor.kind === "fields" ? editor.objectNode : undefined;
}

export interface ListFieldsOptions {
  basePath?: JsonPath;
  /** Restrict to these keys (used for top-level sections). */
  keys?: string[];
  merged?: MergeResult;
}

export function listFields(schema: RootSchema, data: JsonObject, options: ListFieldsOptions = {}): FieldRow[] {
  const basePath = options.basePath ?? [];
  const container = objectNodeAt(schema, data, basePath);
  if (!container) return [];
  const resolved = resolveRef(schema, container) ?? container;
  const outdated = new Map(findDeprecated(schema, data).map((u) => [u.label, u]));
  const keyFilter = options.keys ? new Set(options.keys) : undefined;
  const current = getAt(data, basePath);
  const currentObject =
    current && typeof current === "object" && !Array.isArray(current) ? (current as JsonObject) : {};

  const rows: FieldRow[] = [];
  const add = (key: string, node: SchemaNode, unknown: boolean) => {
    const path = [...basePath, key];
    const value = getAt(data, path);
    const effective = options.merged ? getAt(options.merged.value, path) : value;
    const deprecated = Boolean(node.deprecated || resolveRef(schema, node)?.deprecated);
    // Outdated settings are only worth showing when they are in use.
    if (deprecated && value === undefined) return;
    rows.push({
      key,
      path,
      node,
      info: fieldInfo(schema, node),
      editor: editorFor(schema, node, value ?? effective),
      value,
      effective,
      source: options.merged ? winningLayer(options.merged, path) : undefined,
      outdated:
        outdated.get(path.join(".")) ??
        (deprecated ? { path, label: path.join("."), description: node.description } : undefined),
      unknown,
    });
  };

  for (const [key, node] of Object.entries(resolved.properties ?? {})) {
    if (key === "$schema" || (keyFilter && !keyFilter.has(key))) continue;
    add(key, node, false);
  }
  // Keys the schema doesn't know about, so they can be inspected and removed.
  const known = new Set(Object.keys(resolved.properties ?? {}));
  const allowsExtra = resolved.additionalProperties !== false && resolved.additionalProperties !== undefined;
  if (!allowsExtra) {
    for (const key of Object.keys(currentObject)) {
      if (key === "$schema" || known.has(key)) continue;
      if (keyFilter && !keyFilter.has(key)) continue;
      add(key, {}, true);
    }
  }
  return rows;
}

/** Keys set at the top level that the schema doesn't know. */
export function unknownTopLevelKeys(schema: RootSchema, data: JsonObject): string[] {
  const known = new Set(Object.keys(schema.properties ?? {}));
  return Object.keys(data).filter((k) => !known.has(k));
}
