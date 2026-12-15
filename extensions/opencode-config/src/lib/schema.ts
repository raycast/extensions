import type { JsonPath } from "./config-file";

/**
 * Helpers for reading OpenCode's published JSON Schemas (draft 2020-12).
 *
 * The schemas are the source of truth for field types, enums, descriptions and — most importantly
 * for this extension — which keys are deprecated. Nothing here hard-codes the list of outdated
 * keys: when OpenCode deprecates something new, refreshing the schema is enough to flag it.
 */

export interface SchemaNode {
  $ref?: string;
  type?: string | string[];
  description?: string;
  deprecated?: boolean;
  enum?: unknown[];
  const?: unknown;
  default?: unknown;
  properties?: Record<string, SchemaNode>;
  additionalProperties?: SchemaNode | boolean;
  items?: SchemaNode;
  anyOf?: SchemaNode[];
  oneOf?: SchemaNode[];
  required?: string[];
  pattern?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  $defs?: Record<string, SchemaNode>;
}

export type RootSchema = SchemaNode;

/** Follow `$ref` pointers (only local `#/...` refs are used by OpenCode). */
export function resolveRef(root: RootSchema, node: SchemaNode | undefined): SchemaNode | undefined {
  let current = node;
  const seen = new Set<string>();
  while (current?.$ref) {
    const ref = current.$ref;
    if (seen.has(ref) || !ref.startsWith("#/")) return current;
    seen.add(ref);
    let target: unknown = root;
    for (const raw of ref.slice(2).split("/")) {
      const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
      target = target && typeof target === "object" ? (target as Record<string, unknown>)[key] : undefined;
    }
    const siblings: SchemaNode = { ...current };
    delete siblings.$ref;
    // Sibling keywords (description, deprecated) on the referencing node take precedence.
    current = target ? { ...(target as SchemaNode), ...siblings } : undefined;
  }
  return current;
}

function jsonType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

/** Whether a value has the JSON type (and enum/const membership) a schema node expects. */
export function typeMatches(root: RootSchema, node: SchemaNode, value: unknown): boolean {
  const resolved = resolveRef(root, node);
  if (!resolved) return false;
  if (resolved.const !== undefined) return resolved.const === value;
  if (resolved.enum) return resolved.enum.includes(value);
  const branches = resolved.anyOf ?? resolved.oneOf;
  if (branches) return branches.some((b) => typeMatches(root, b, value));
  if (resolved.type === undefined) return true;
  const actual = jsonType(value);
  const types = Array.isArray(resolved.type) ? resolved.type : [resolved.type];
  return types.some((t) => t === actual || (t === "number" && actual === "integer"));
}

/**
 * How well an object fits an object branch, beyond its JSON type: -1 when a required key is
 * missing or a fixed value (`const`/`enum`) differs, otherwise higher for fewer unknown keys.
 * Object branches of a union usually differ only in their keys (e.g. `{path}` vs `{repository}`).
 */
export function objectFit(root: RootSchema, node: SchemaNode, value: unknown): number {
  const resolved = resolveRef(root, node);
  if (!resolved || !value || typeof value !== "object" || Array.isArray(value)) return 0;
  const object = value as Record<string, unknown>;
  if ((resolved.required ?? []).some((key) => !(key in object))) return -1;
  const properties = resolved.properties ?? {};
  let unknown = 0;
  for (const [key, child] of Object.entries(object)) {
    const property = resolveRef(root, properties[key]);
    if (!property) {
      if (resolved.additionalProperties === false) unknown++;
      continue;
    }
    if (property.const !== undefined && property.const !== child) return -1;
    if (property.enum && !property.enum.includes(child)) return -1;
  }
  return 1000 - unknown;
}

/** Pick the `anyOf`/`oneOf` branch a value belongs to. */
export function matchBranch(root: RootSchema, node: SchemaNode, value: unknown): SchemaNode | undefined {
  const resolved = resolveRef(root, node);
  const branches = resolved?.anyOf ?? resolved?.oneOf;
  if (!branches) return resolved;
  const typed = branches.filter((b) => typeMatches(root, b, value));
  if (typed.length <= 1) return typed[0];
  // Several branches take this JSON type (objects): prefer the one whose keys and fixed values
  // fit; the first one stays the fallback when none fits fully.
  let best = typed[0];
  let bestFit = objectFit(root, best, value);
  for (const branch of typed.slice(1)) {
    const fit = objectFit(root, branch, value);
    if (fit > bestFit) {
      best = branch;
      bestFit = fit;
    }
  }
  return best;
}

/** Schema of a child property/element, or undefined when the schema doesn't describe it. */
export function childSchema(
  root: RootSchema,
  node: SchemaNode | undefined,
  key: string | number,
  value?: unknown,
): SchemaNode | undefined {
  const resolved = resolveRef(root, node);
  if (!resolved) return undefined;
  if (resolved.anyOf || resolved.oneOf) {
    const branch = value === undefined ? undefined : matchBranch(root, resolved, value);
    const candidates = branch ? [branch] : (resolved.anyOf ?? resolved.oneOf ?? []);
    for (const candidate of candidates) {
      const found = childSchema(root, candidate, key);
      if (found) return found;
    }
    return undefined;
  }
  if (typeof key === "number") return resolved.items;
  if (resolved.properties?.[key]) return resolved.properties[key];
  if (resolved.additionalProperties && typeof resolved.additionalProperties === "object") {
    return resolved.additionalProperties;
  }
  return undefined;
}

/** Schema at a path inside a config, following the shape of `data` to pick union branches. */
export function schemaAt(root: RootSchema, jsonPath: JsonPath, data?: unknown): SchemaNode | undefined {
  let node: SchemaNode | undefined = root;
  let value: unknown = data;
  for (const key of jsonPath) {
    const container = value;
    value = container && typeof container === "object" ? (container as Record<string, unknown>)[key] : undefined;
    node = childSchema(root, node, key, container);
    if (!node) return undefined;
  }
  return resolveRef(root, node);
}

// ---------------------------------------------------------------------------------------------
// Deprecation
// ---------------------------------------------------------------------------------------------

export interface DeprecatedUsage {
  path: JsonPath;
  /** Human readable dotted path, e.g. `provider` or `compaction.prune`. */
  label: string;
  description?: string;
  /** Suggested replacement, when the schema or our knowledge base knows one. */
  replacement?: string;
}

/**
 * Known V1 → V2 replacements for keys whose schema description doesn't say what replaces them.
 * Keys are dotted paths; `*` matches any single segment.
 */
const KNOWN_REPLACEMENTS: Record<string, string> = {
  provider: "providers",
  permission: "permissions",
  agent: "agents",
  mode: "agents",
  command: "commands",
  plugin: "plugins",
  snapshot: "snapshots",
  reference: "references",
  autoupdate: "update",
  autoshare: "share",
  tools: "permissions",
  attachment: "media",
  subagent_depth: "experimental.subagent_depth",
  disabled_providers: "policies",
  enabled_providers: "policies",
  "mcp.*": "mcp.servers.*",
  "experimental.mcp_timeout": "mcp.timeout",
};

function lookupKnownReplacement(jsonPath: JsonPath): string | undefined {
  const segments = jsonPath.map(String);
  for (const [pattern, replacement] of Object.entries(KNOWN_REPLACEMENTS)) {
    const parts = pattern.split(".");
    if (parts.length !== segments.length) continue;
    if (parts.every((p, i) => p === "*" || p === segments[i])) {
      return replacement.replace("*", segments[segments.length - 1]);
    }
  }
  return undefined;
}

/** Parse hints like "@deprecated Use 'references' field instead" from a description. */
export function replacementFromDescription(description?: string): string | undefined {
  const match = description?.match(/use\s+['"`]([\w.]+)['"`]/i);
  return match?.[1];
}

function formatPath(jsonPath: JsonPath): string {
  return jsonPath.map((k) => (typeof k === "number" ? `[${k}]` : k)).join(".");
}

/**
 * Every place in `data` that uses a deprecated key or a deprecated shape (anyOf branch).
 * Children of deprecated keys aren't reported separately.
 */
export function findDeprecated(root: RootSchema, data: unknown): DeprecatedUsage[] {
  const results: DeprecatedUsage[] = [];

  const report = (jsonPath: JsonPath, node: SchemaNode) => {
    results.push({
      path: jsonPath,
      label: formatPath(jsonPath),
      description: node.description,
      replacement: lookupKnownReplacement(jsonPath) ?? replacementFromDescription(node.description),
    });
  };

  const walk = (rawNode: SchemaNode | undefined, value: unknown, jsonPath: JsonPath) => {
    let node = resolveRef(root, rawNode);
    if (!node || value === undefined) return;
    if (node.anyOf || node.oneOf) {
      const branch = resolveRef(root, matchBranch(root, node, value));
      if (!branch) return;
      if (branch.deprecated) {
        report(jsonPath, { ...branch, description: branch.description ?? node.description });
        return;
      }
      node = branch;
    }
    if (Array.isArray(value)) {
      if (node.items) value.forEach((item, i) => walk(node!.items, item, [...jsonPath, i]));
      return;
    }
    if (value === null || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      let childNode = node.properties?.[key];
      if (!childNode && node.additionalProperties && typeof node.additionalProperties === "object") {
        childNode = node.additionalProperties;
      }
      if (!childNode) continue;
      const resolvedChild = resolveRef(root, childNode);
      if (childNode.deprecated || resolvedChild?.deprecated) {
        report([...jsonPath, key], {
          ...resolvedChild,
          description: childNode.description ?? resolvedChild?.description,
        });
        continue;
      }
      walk(childNode, child, [...jsonPath, key]);
    }
  };

  walk(root, data, []);
  return results;
}

// ---------------------------------------------------------------------------------------------
// Field description for generated forms
// ---------------------------------------------------------------------------------------------

export type FieldKind =
  "boolean" | "string" | "number" | "integer" | "enum" | "string-list" | "object" | "list" | "union";

export interface FieldInfo {
  kind: FieldKind;
  description?: string;
  deprecated: boolean;
  nullable: boolean;
  enumValues?: unknown[];
  /** For unions: the non-null branches. */
  branches?: SchemaNode[];
  node: SchemaNode;
}

export function fieldInfo(root: RootSchema, raw: SchemaNode): FieldInfo {
  const node = resolveRef(root, raw) ?? raw;
  const base = {
    description: raw.description ?? node.description,
    deprecated: Boolean(raw.deprecated || node.deprecated),
  };
  const branches = node.anyOf ?? node.oneOf;
  if (branches) {
    const nonNull = branches.filter((b) => resolveRef(root, b)?.type !== "null");
    const nullable = nonNull.length !== branches.length;
    if (nonNull.length === 1) {
      const inner = fieldInfo(root, { ...nonNull[0], description: base.description });
      return { ...inner, ...base, deprecated: base.deprecated || inner.deprecated, nullable };
    }
    const resolved = nonNull.map((b) => resolveRef(root, b) ?? b);
    if (resolved.every((b) => b.const !== undefined || b.enum)) {
      const enumValues = resolved.flatMap((b) => (b.enum ? b.enum : [b.const]));
      return { kind: "enum", ...base, nullable, enumValues, node };
    }
    return { kind: "union", ...base, nullable, branches: nonNull, node };
  }
  if (node.enum) return { kind: "enum", ...base, nullable: false, enumValues: node.enum, node };
  if (node.const !== undefined) return { kind: "enum", ...base, nullable: false, enumValues: [node.const], node };
  const type = Array.isArray(node.type) ? node.type.find((t) => t !== "null") : node.type;
  const nullable = Array.isArray(node.type) && node.type.includes("null");
  switch (type) {
    case "boolean":
    case "string":
    case "number":
    case "integer":
      return { kind: type, ...base, nullable, node };
    case "array": {
      const item = node.items ? resolveRef(root, node.items) : undefined;
      return { kind: item?.type === "string" && !item.enum ? "string-list" : "list", ...base, nullable, node };
    }
    default:
      return { kind: "object", ...base, nullable, node };
  }
}

export interface TopLevelField {
  key: string;
  info: FieldInfo;
}

export function topLevelFields(root: RootSchema): TopLevelField[] {
  return Object.entries(root.properties ?? {})
    .filter(([key]) => key !== "$schema")
    .map(([key, node]) => ({ key, info: fieldInfo(root, node) }));
}

// ---------------------------------------------------------------------------------------------
// Skeletons for new entries
// ---------------------------------------------------------------------------------------------

/** A minimal value with every required property filled in, to start a new entry from. */
export function skeletonFor(root: RootSchema, raw: SchemaNode | undefined, depth = 0): unknown {
  const node = resolveRef(root, raw);
  if (!node || depth > 4) return undefined;
  const branches = node.anyOf ?? node.oneOf;
  if (branches) {
    const object = branches.find((b) => resolveRef(root, b)?.type === "object") ?? branches[0];
    return skeletonFor(root, object, depth + 1);
  }
  if (node.const !== undefined) return node.const;
  if (node.enum) return node.enum[0];
  const type = Array.isArray(node.type) ? node.type.find((t) => t !== "null") : node.type;
  switch (type) {
    case "object": {
      const out: Record<string, unknown> = {};
      for (const key of node.required ?? []) {
        const value = skeletonFor(root, node.properties?.[key], depth + 1);
        out[key] = value === undefined ? "" : value;
      }
      return out;
    }
    case "array":
      return [];
    case "string":
      return "";
    case "boolean":
      return false;
    case "number":
    case "integer":
      return node.exclusiveMinimum !== undefined ? node.exclusiveMinimum + 1 : (node.minimum ?? 0);
    default:
      return undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// Union branches as choices ("Local" / "Remote" server, "Git" / "Local" reference…)
// ---------------------------------------------------------------------------------------------

export interface BranchChoice {
  label: string;
  node: SchemaNode;
}

function titleCase(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A short label for one branch of a union. */
export function branchLabel(root: RootSchema, raw: SchemaNode): string {
  const node = resolveRef(root, raw) ?? raw;
  // A discriminating property with a single allowed value, e.g. `type: "local"`.
  for (const prop of Object.values(node.properties ?? {})) {
    const resolved = resolveRef(root, prop);
    const only = resolved?.const ?? (resolved?.enum?.length === 1 ? resolved.enum[0] : undefined);
    if (typeof only === "string") return titleCase(only);
  }
  if (raw.$ref) {
    const name = raw.$ref.split("/").pop() ?? "";
    const parts = name
      .split(".")
      .map((p) => p.replace(/Encoded$/, ""))
      .filter((p) => p && p !== "Config" && p !== "Entry");
    const last = parts.pop();
    if (last) return titleCase(last);
  }
  const type = Array.isArray(node.type) ? node.type[0] : node.type;
  if (type === "string") return "Text";
  if (type === "boolean") return "On/Off";
  if (type === "array") return "List";
  return titleCase(type ?? "Value");
}

/** The shapes a setting accepts, for "what kind of entry?" pickers. Null is left out. */
export function branchChoices(root: RootSchema, raw: SchemaNode | undefined): BranchChoice[] {
  const node = resolveRef(root, raw);
  if (!node) return [];
  const branches = (node.anyOf ?? node.oneOf ?? [raw as SchemaNode]).filter(
    (b) => resolveRef(root, b)?.type !== "null",
  );
  return branches.map((b) => ({ label: branchLabel(root, b), node: b }));
}
