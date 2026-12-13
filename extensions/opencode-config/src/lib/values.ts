import { fieldInfo, FieldInfo, matchBranch, resolveRef, RootSchema, SchemaNode, typeMatches } from "./schema";

/** How a single setting is edited in the UI. */
export type EditorKind =
  | "boolean"
  | "enum"
  | "text"
  | "number"
  | "string-list"
  | "fields"
  | "entries"
  | "string-map"
  | "rules"
  | "items"
  | "json";

export interface Editor {
  kind: EditorKind;
  /** Field info of the branch being edited (unions resolve to the branch matching the value). */
  info: FieldInfo;
  /** For "fields": the object node whose properties are listed. */
  objectNode?: SchemaNode;
  /** For "entries"/"string-map": the schema of each entry. For "rules"/"items": of each item. */
  itemNode?: SchemaNode;
  /** True when the setting accepts other shapes too (so "Edit as JSON" is worth offering). */
  hasAlternatives: boolean;
  /** Editors of the other shapes a union setting accepts. */
  alternatives?: EditorKind[];
}

const SIMPLE: FieldInfo["kind"][] = ["boolean", "enum", "string", "number", "integer", "string-list"];

function hasProperties(root: RootSchema, node: SchemaNode): boolean {
  const resolved = resolveRef(root, node);
  return Boolean(resolved?.properties && Object.keys(resolved.properties).length > 0);
}

function isRuleNode(root: RootSchema, node: SchemaNode | undefined): boolean {
  const props = resolveRef(root, node)?.properties;
  return Boolean(props?.action && props.resource && props.effect);
}

function isStringNode(root: RootSchema, node: SchemaNode): boolean {
  const resolved = resolveRef(root, node);
  return resolved?.type === "string" && !resolved.enum;
}

function editorFromInfo(root: RootSchema, info: FieldInfo, hasAlternatives: boolean): Editor {
  switch (info.kind) {
    case "boolean":
      return { kind: "boolean", info, hasAlternatives };
    case "enum":
      return { kind: "enum", info, hasAlternatives };
    case "string":
      return { kind: "text", info, hasAlternatives };
    case "number":
    case "integer":
      return { kind: "number", info, hasAlternatives };
    case "string-list":
      return { kind: "string-list", info, hasAlternatives };
    case "object": {
      const node = resolveRef(root, info.node);
      if (hasProperties(root, info.node)) return { kind: "fields", info, objectNode: node, hasAlternatives };
      const entry = node?.additionalProperties;
      if (entry && typeof entry === "object") {
        const kind = isStringNode(root, entry) ? "string-map" : "entries";
        return { kind, info, itemNode: entry, hasAlternatives };
      }
      return { kind: "json", info, hasAlternatives };
    }
    case "list": {
      const item = resolveRef(root, info.node)?.items;
      return { kind: isRuleNode(root, item) ? "rules" : "items", info, itemNode: item, hasAlternatives };
    }
    default:
      return { kind: "json", info, hasAlternatives };
  }
}

/**
 * How good an editor a union branch makes. General simple editors win, then nested fields, then
 * raw JSON. Single-value constants (`false`, `"none"`) rank last: they are shorthands, not
 * something to build a form around.
 */
function branchScore(root: RootSchema, info: FieldInfo): number {
  if (info.kind === "enum") return (info.enumValues?.length ?? 0) > 1 ? 3 : 0;
  if (SIMPLE.includes(info.kind)) return 3;
  const kind = editorFromInfo(root, info, false).kind;
  return kind === "json" ? 1 : 2;
}

/** Choose the editor for a setting, given its schema node and current value. */
export function editorFor(root: RootSchema, node: SchemaNode, value: unknown): Editor {
  const info = fieldInfo(root, node);
  if (info.kind !== "union" || !info.branches) return editorFromInfo(root, info, false);

  const isSet = value !== undefined && value !== null;
  // For an object, several object branches can take it: use the one its keys fit.
  const fitting = isSet && typeof value === "object" ? matchBranch(root, info.node, value) : undefined;
  const candidates = info.branches
    .filter((branch) => (fitting ? branch === fitting : !isSet || typeMatches(root, branch, value)))
    .map((branch) => fieldInfo(root, branch));
  if (candidates.length === 0) return { kind: "json", info, hasAlternatives: true };
  const chosen = candidates.reduce((best, next) => (branchScore(root, next) > branchScore(root, best) ? next : best));
  const editor = editorFromInfo(root, { ...chosen, description: info.description, nullable: info.nullable }, true);
  const alternatives = info.branches
    .map((branch) => fieldInfo(root, branch))
    .filter((branch) => branch !== chosen && branchScore(root, branch) > 0)
    .map((branch) => editorFromInfo(root, branch, true).kind)
    .filter((kind) => kind !== editor.kind);
  return { ...editor, alternatives: [...new Set(alternatives)] };
}

// ---------------------------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------------------------

const ACRONYMS: Record<string, string> = {
  mcp: "MCP",
  lsp: "LSP",
  id: "ID",
  url: "URL",
  api: "API",
  tui: "TUI",
  vcs: "VCS",
  ttl: "TTL",
  vm: "VM",
};

/** `tool_output` → "Tool Output". Dotted ids (keybinds) are left alone. */
export function humanizeKey(key: string): string {
  if (key.includes(".") || key.startsWith("$")) return key;
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((word) => ACRONYMS[word.toLowerCase()] ?? word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Short, single-line preview of a value. */
export function previewValue(value: unknown, max = 48): string {
  let text: string;
  if (value === undefined) return "Not set";
  if (value === null) text = "null";
  else if (typeof value === "boolean") text = value ? "On" : "Off";
  else if (typeof value === "string") text = value === "" ? '""' : value;
  else if (typeof value === "number") text = String(value);
  else if (Array.isArray(value)) {
    if (value.length === 0) text = "Empty list";
    else if (value.every((v) => typeof v === "string")) text = value.join(", ");
    else text = `${value.length} item${value.length === 1 ? "" : "s"}`;
  } else {
    const count = Object.keys(value as object).length;
    text = count === 0 ? "Empty" : `${count} setting${count === 1 ? "" : "s"}`;
  }
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

export function toJsonText(value: unknown): string {
  return value === undefined ? "" : JSON.stringify(value, null, 2);
}

// ---------------------------------------------------------------------------------------------
// Parsing form input
// ---------------------------------------------------------------------------------------------

export type Parsed = { value: unknown; error?: undefined } | { value?: undefined; error: string };

export function parseStringList(text: string): string[] | undefined {
  const items = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

export function parseNumberInput(text: string, node: SchemaNode, integer: boolean): Parsed {
  const trimmed = text.trim();
  if (trimmed === "") return { value: undefined };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { error: "Enter a number" };
  if (integer && !Number.isInteger(value)) return { error: "Enter a whole number" };
  if (node.minimum !== undefined && value < node.minimum) return { error: `Must be at least ${node.minimum}` };
  if (node.exclusiveMinimum !== undefined && value <= node.exclusiveMinimum) {
    return { error: `Must be greater than ${node.exclusiveMinimum}` };
  }
  if (node.maximum !== undefined && value > node.maximum) return { error: `Must be at most ${node.maximum}` };
  return { value };
}

export function parseJsonInput(text: string): Parsed {
  if (text.trim() === "") return { value: undefined };
  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    return { error: `Invalid JSON: ${(error as Error).message}` };
  }
}

// ---------------------------------------------------------------------------------------------
// String maps (headers, environment variables) and command lines
// ---------------------------------------------------------------------------------------------

/** `{ A: "1" }` → `A=1` lines (or `A: 1` for headers). */
export function formatStringMap(value: unknown, separator: "=" | ": " = "="): string {
  if (!value || typeof value !== "object") return "";
  return Object.entries(value as Record<string, unknown>)
    .map(([k, v]) => `${k}${separator}${String(v)}`)
    .join("\n");
}

export function parseStringMap(text: string, separator: "=" | ":" = "="): Parsed {
  const out: Record<string, string> = {};
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const index = line.indexOf(separator);
    if (index <= 0) return { error: `Use ${separator === "=" ? "NAME=value" : "Name: value"} on each line` };
    out[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  return { value: lines.length > 0 ? out : undefined };
}

/** Split a command line into arguments, honouring single and double quotes and backslashes. */
export function splitCommand(text: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: '"' | "'" | undefined;
  let started = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = undefined;
      else if (ch === "\\" && quote === '"' && i + 1 < text.length) current += text[++i];
      else current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
    } else if (ch === "\\" && i + 1 < text.length) {
      current += text[++i];
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) args.push(current);
      current = "";
      started = false;
    } else {
      current += ch;
      started = true;
    }
  }
  if (started) args.push(current);
  return args;
}

/** Join arguments into a command line that `splitCommand` turns back into the same list. */
export function joinCommand(args: unknown): string {
  if (!Array.isArray(args)) return "";
  return args
    .map(String)
    .map((arg) => (arg === "" ? '""' : /[\s"'\\]/.test(arg) ? `'${arg.replace(/'/g, `'"'"'`)}'` : arg))
    .join(" ");
}
