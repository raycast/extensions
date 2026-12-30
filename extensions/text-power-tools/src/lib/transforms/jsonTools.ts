import { parseCsvRows } from "./csv";
import { ExecutionResult } from "../types";

export type JsonTransformMode =
  | "flatten"
  | "unflatten"
  | "jsonToCsv"
  | "csvToJson"
  | "jsonToTypeScript"
  | "extractPath"
  | "arrayToJsonl"
  | "jsonlToArray"
  | "renameKeys"
  | "explodeArray"
  | "extractKeys";
export type MissingBehavior = "skip" | "strict";
export type JsonlErrorMode = "stop" | "skip";
export type RenameTargetCase = "camelCase" | "snake_case" | "kebab-case" | "PascalCase";
export type EmptyArrayPolicy = "skip" | "keepNull" | "keepEmpty";
export type ExplodeOutputFormat = "json" | "jsonl" | "csv";

export interface JsonTransformOptions {
  path?: string;
  missingBehavior?: MissingBehavior;
  onError?: JsonlErrorMode;
  targetCase?: RenameTargetCase;
  maxDepth?: string | number;
  renameRules?: string;
  keySeparator?: string;
  emptyArrayPolicy?: EmptyArrayPolicy;
  outputFormat?: ExplodeOutputFormat;
}

const UNSAFE_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
const ARRAY_INDEX_RE = /^(0|[1-9]\d*)$/;
const MAX_ARRAY_INDEX = 100_000;
const CANONICAL_NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function parseJsonInput(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON: ${detail}`);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSafeKey(key: string): boolean {
  return !UNSAFE_KEYS.has(key);
}

function isArrayIndexSegment(segment: string): boolean {
  if (!ARRAY_INDEX_RE.test(segment)) {
    return false;
  }
  const n = Number(segment);
  return Number.isInteger(n) && n >= 0 && n <= MAX_ARRAY_INDEX;
}

function setSafeProperty(target: Record<string, unknown> | unknown[], key: string | number, value: unknown): void {
  if (typeof key === "string" && !isSafeKey(key)) {
    throw new Error(`Unsafe key "${key}" is not allowed.`);
  }
  if (Array.isArray(target) && typeof key === "number") {
    target[key] = value;
  } else {
    Object.defineProperty(target, key, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
}

function hasOwn(target: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

function flattenJson(input: string): ExecutionResult {
  const parsed = parseJsonInput(input);

  if (parsed === null || typeof parsed !== "object") {
    return {
      output: JSON.stringify(parsed, null, 2),
      message: "Primitive JSON value unchanged",
    };
  }

  if (Array.isArray(parsed) && parsed.length === 0) {
    return {
      output: "[]",
      message: "Empty JSON array",
    };
  }

  if (isPlainObject(parsed) && Object.keys(parsed).length === 0) {
    return {
      output: "{}",
      message: "Empty JSON object",
    };
  }

  const out: Record<string, unknown> = {};

  function visit(value: unknown, prefix: string): void {
    if (value === null || typeof value !== "object") {
      setSafeProperty(out, prefix, value);
      return;
    }

    if (Array.isArray(value)) {
      if (value.length === 0) {
        setSafeProperty(out, prefix, []);
        return;
      }
      for (let i = 0; i < value.length; i += 1) {
        const nextKey = prefix ? `${prefix}.${i}` : String(i);
        visit(value[i], nextKey);
      }
      return;
    }

    const keys = Object.keys(value);
    if (keys.length === 0) {
      setSafeProperty(out, prefix, {});
      return;
    }
    for (const key of keys) {
      if (!isSafeKey(key)) {
        throw new Error(`Unsafe key "${key}" is not allowed.`);
      }
      const nextKey = prefix ? `${prefix}.${key}` : key;
      visit((value as Record<string, unknown>)[key], nextKey);
    }
  }

  visit(parsed, "");

  const count = Object.keys(out).length;
  return {
    output: JSON.stringify(out, null, 2),
    message: `Flattened to ${count} key${count === 1 ? "" : "s"}`,
  };
}

function unflattenJson(input: string): ExecutionResult {
  const parsed = parseJsonInput(input);

  if (Array.isArray(parsed)) {
    return {
      output: JSON.stringify(parsed, null, 2),
      message: "Input is already a JSON array",
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      output: JSON.stringify(parsed, null, 2),
      message: "Primitive JSON value unchanged",
    };
  }

  const entries = Object.entries(parsed);
  if (entries.length === 0) {
    return {
      output: "{}",
      message: "Empty JSON object",
    };
  }

  // Validate all keys up front for prototype pollution safety
  const splitEntries = entries.map(([rawKey, value]) => {
    const segments = rawKey.split(".");
    for (const seg of segments) {
      if (!isSafeKey(seg)) {
        throw new Error(`Unsafe key "${seg}" is not allowed.`);
      }
    }
    return { rawKey, segments, value };
  });

  const rootIsArray = splitEntries.every(({ segments }) => isArrayIndexSegment(segments[0]));
  const root: Record<string, unknown> | unknown[] = rootIsArray ? [] : {};

  for (const { rawKey, segments, value } of splitEntries) {
    let current: Record<string, unknown> | unknown[] = root;

    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i];
      const isLast = i === segments.length - 1;
      const key: string | number = Array.isArray(current) && isArrayIndexSegment(seg) ? Number(seg) : seg;

      if (isLast) {
        setSafeProperty(current, key, value);
        break;
      }

      const nextSeg = segments[i + 1];
      const shouldBeArray = isArrayIndexSegment(nextSeg);

      if (!hasOwn(current, key)) {
        const nextContainer: Record<string, unknown> | unknown[] = shouldBeArray ? [] : {};
        setSafeProperty(current, key, nextContainer);
        current = nextContainer;
      } else {
        const existing = (current as Record<string, unknown>)[key];
        if (existing === null || typeof existing !== "object") {
          throw new Error(
            `Conflicting path at "${rawKey}": "${segments.slice(0, i + 1).join(".")}" is not an object or array.`,
          );
        }
        if (Array.isArray(existing) && !isArrayIndexSegment(nextSeg)) {
          // Promote array container to object when non-numeric key shares prefix
          const promoted: Record<string, unknown> = {};
          for (let idx = 0; idx < existing.length; idx += 1) {
            if (idx in existing) {
              setSafeProperty(promoted, String(idx), existing[idx]);
            }
          }
          setSafeProperty(current, key, promoted);
          current = promoted;
        } else {
          current = existing as Record<string, unknown> | unknown[];
        }
      }
    }
  }

  return {
    output: JSON.stringify(root, null, 2),
    message: `Unflattened ${entries.length} key${entries.length === 1 ? "" : "s"}`,
  };
}

function escapeCsvField(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n") || value.includes("\r")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function serializeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "object") {
    return escapeCsvField(JSON.stringify(value));
  }
  return escapeCsvField(String(value));
}

function jsonToCsv(input: string): ExecutionResult {
  const parsed = parseJsonInput(input);
  let rows: Record<string, unknown>[];

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { output: "", message: "Empty JSON array (0 rows)" };
    }
    for (let i = 0; i < parsed.length; i += 1) {
      if (!isPlainObject(parsed[i])) {
        throw new Error(`JSON to CSV expects an array of objects (element at index ${i} is not an object).`);
      }
    }
    rows = parsed as Record<string, unknown>[];
  } else if (isPlainObject(parsed)) {
    rows = [parsed];
  } else {
    throw new Error("JSON to CSV expects a JSON object or an array of objects.");
  }

  const headerSet = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      headerSet.add(key);
    }
  }
  const headers = Array.from(headerSet);

  if (headers.length === 0) {
    return { output: "", message: "JSON objects have no keys" };
  }

  const lines: string[] = [headers.map(escapeCsvField).join(",")];
  for (const row of rows) {
    const cells = headers.map((header) => (hasOwn(row, header) ? serializeCsvCell(row[header]) : ""));
    lines.push(cells.join(","));
  }

  return {
    output: lines.join("\n"),
    message: `Converted ${rows.length} row${rows.length === 1 ? "" : "s"} × ${headers.length} column${headers.length === 1 ? "" : "s"} to CSV`,
  };
}

function parseCsvRecords(input: string) {
  const records = parseCsvRows(input).map((row) => row.fields);
  // Drop trailing completely empty line if present
  while (records.length > 0) {
    const last = records[records.length - 1];
    if (last.length === 1 && last[0] === "") {
      records.pop();
    } else {
      break;
    }
  }

  return records;
}

function autoTypeCsvValue(raw: string): unknown {
  if (raw === "true") {
    return true;
  }
  if (raw === "false") {
    return false;
  }
  if (raw === "null") {
    return null;
  }
  if (CANONICAL_NUMBER_RE.test(raw)) {
    const num = Number(raw);
    if (Number.isFinite(num)) {
      return num;
    }
  }
  return raw;
}

function csvToJson(input: string): ExecutionResult {
  const records = parseCsvRecords(input);
  if (records.length === 0) {
    return { output: "[]", message: "Empty CSV input" };
  }

  const headers = records[0];
  const objects: Record<string, unknown>[] = [];

  for (let r = 1; r < records.length; r += 1) {
    const row = records[r];
    if (row.length === 1 && row[0] === "" && headers.length > 1) {
      continue;
    }
    const obj: Record<string, unknown> = {};
    const colCount = Math.max(headers.length, row.length);
    for (let c = 0; c < colCount; c += 1) {
      const header = c < headers.length && headers[c] !== "" ? headers[c] : `column_${c + 1}`;
      if (!isSafeKey(header)) {
        throw new Error(`Unsafe column header "${header}" is not allowed.`);
      }
      const rawValue = c < row.length ? row[c] : "";
      setSafeProperty(obj, header, autoTypeCsvValue(rawValue));
    }
    objects.push(obj);
  }

  return {
    output: JSON.stringify(objects, null, 2),
    message: `Converted ${objects.length} row${objects.length === 1 ? "" : "s"} to JSON`,
  };
}

interface FieldSchema {
  type: InferredType;
  optional: boolean;
}

type InferredType =
  | { kind: "primitive"; name: "string" | "number" | "boolean" | "null" | "unknown" }
  | { kind: "array"; element: InferredType }
  | { kind: "object"; fields: Map<string, FieldSchema> }
  | { kind: "union"; members: InferredType[] };

function inferValueType(value: unknown): InferredType {
  if (value === null) {
    return { kind: "primitive", name: "null" };
  }
  if (typeof value === "string") {
    return { kind: "primitive", name: "string" };
  }
  if (typeof value === "number") {
    return { kind: "primitive", name: "number" };
  }
  if (typeof value === "boolean") {
    return { kind: "primitive", name: "boolean" };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return { kind: "array", element: { kind: "primitive", name: "unknown" } };
    }
    return { kind: "array", element: mergeTypes(value.map(inferValueType)) };
  }
  if (isPlainObject(value)) {
    const fields = new Map<string, FieldSchema>();
    for (const [k, v] of Object.entries(value)) {
      fields.set(k, { type: inferValueType(v), optional: false });
    }
    return { kind: "object", fields };
  }
  return { kind: "primitive", name: "unknown" };
}

function mergeObjectTypes(
  objects: Extract<InferredType, { kind: "object" }>[],
): Extract<InferredType, { kind: "object" }> {
  const allKeys = new Set<string>();
  for (const obj of objects) {
    for (const key of obj.fields.keys()) {
      allKeys.add(key);
    }
  }

  const mergedFields = new Map<string, FieldSchema>();
  for (const key of allKeys) {
    let optional = false;
    const typesForKey: InferredType[] = [];
    for (const obj of objects) {
      const field = obj.fields.get(key);
      if (!field) {
        optional = true;
      } else {
        if (field.optional) {
          optional = true;
        }
        typesForKey.push(field.type);
      }
    }
    mergedFields.set(key, {
      type: mergeTypes(typesForKey),
      optional,
    });
  }

  return { kind: "object", fields: mergedFields };
}

function mergeTypes(types: InferredType[]): InferredType {
  const flat: InferredType[] = [];
  for (const t of types) {
    if (t.kind === "union") {
      flat.push(...t.members);
    } else {
      flat.push(t);
    }
  }

  const primitives = new Set<"string" | "number" | "boolean" | "null" | "unknown">();
  const arrays: Extract<InferredType, { kind: "array" }>[] = [];
  const objects: Extract<InferredType, { kind: "object" }>[] = [];

  for (const t of flat) {
    if (t.kind === "primitive") {
      primitives.add(t.name);
    } else if (t.kind === "array") {
      arrays.push(t);
    } else if (t.kind === "object") {
      objects.push(t);
    }
  }

  // Drop "unknown" when more specific types exist
  if (primitives.has("unknown") && (primitives.size > 1 || arrays.length > 0 || objects.length > 0)) {
    primitives.delete("unknown");
  }

  const members: InferredType[] = [];
  const primitiveOrder: Array<"string" | "number" | "boolean" | "null" | "unknown"> = [
    "string",
    "number",
    "boolean",
    "null",
    "unknown",
  ];
  for (const p of primitiveOrder) {
    if (primitives.has(p)) {
      members.push({ kind: "primitive", name: p });
    }
  }
  if (arrays.length > 0) {
    members.push({ kind: "array", element: mergeTypes(arrays.map((a) => a.element)) });
  }
  if (objects.length > 0) {
    members.push(mergeObjectTypes(objects));
  }

  if (members.length === 0) {
    return { kind: "primitive", name: "unknown" };
  }
  if (members.length === 1) {
    return members[0];
  }
  return { kind: "union", members };
}

function toPascalCase(raw: string): string {
  const parts = raw
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return "Item";
  }
  let name = parts.map((p) => p[0].toUpperCase() + p.slice(1)).join("");
  if (/^\d/.test(name)) {
    name = `Item${name}`;
  }
  return name;
}

function singularizeSimple(name: string): string {
  if (name.length > 4 && name.endsWith("ies")) {
    return `${name.slice(0, -3)}y`;
  }
  if (name.length > 4 && /(?:ches|shes|xes|zes|ses)$/.test(name)) {
    return name.slice(0, -2);
  }
  if (name.length > 2 && name.endsWith("s") && !name.endsWith("ss")) {
    return name.slice(0, -1);
  }
  return name;
}

function formatPropertyKey(key: string): string {
  return IDENTIFIER_RE.test(key) ? key : JSON.stringify(key);
}

function jsonToTypeScript(input: string): ExecutionResult {
  const parsed = parseJsonInput(input);
  const rootType = inferValueType(parsed);

  const usedNames = new Set<string>(["Root"]);
  const declarations: string[] = [];

  function allocName(hint: string): string {
    const base = toPascalCase(hint);
    let candidate = base;
    let counter = 2;
    while (usedNames.has(candidate)) {
      candidate = `${base}${counter}`;
      counter += 1;
    }
    usedNames.add(candidate);
    return candidate;
  }

  function emitInterface(name: string, objType: Extract<InferredType, { kind: "object" }>): void {
    const index = declarations.length;
    declarations.push(""); // Reserve slot so parent appears before children

    const lines: string[] = [];
    for (const [key, field] of objType.fields.entries()) {
      const optionalMark = field.optional ? "?" : "";
      const typeStr = renderType(field.type, key);
      lines.push(`  ${formatPropertyKey(key)}${optionalMark}: ${typeStr};`);
    }

    if (lines.length === 0) {
      declarations[index] = `export interface ${name} {}`;
    } else {
      declarations[index] = `export interface ${name} {\n${lines.join("\n")}\n}`;
    }
  }

  function renderType(type: InferredType, keyHint: string): string {
    switch (type.kind) {
      case "primitive":
        return type.name;
      case "array": {
        const elementHint = singularizeSimple(keyHint);
        const elemStr = renderType(type.element, elementHint);
        if (type.element.kind === "union") {
          return `(${elemStr})[]`;
        }
        return `${elemStr}[]`;
      }
      case "object": {
        if (type.fields.size === 0) {
          return "Record<string, unknown>";
        }
        const interfaceName = allocName(keyHint);
        emitInterface(interfaceName, type);
        return interfaceName;
      }
      case "union":
        return type.members.map((m) => renderType(m, keyHint)).join(" | ");
    }
  }

  if (rootType.kind === "object") {
    emitInterface("Root", rootType);
  } else if (rootType.kind === "array" && rootType.element.kind === "object" && rootType.element.fields.size > 0) {
    const itemName = allocName("RootItem");
    declarations.push(`export type Root = ${itemName}[];`);
    emitInterface(itemName, rootType.element);
  } else {
    const rootExpr = renderType(rootType, "RootItem");
    declarations.unshift(`export type Root = ${rootExpr};`);
  }

  return {
    output: declarations.join("\n\n"),
    message: `Generated ${declarations.length} TypeScript declaration${declarations.length === 1 ? "" : "s"}`,
  };
}

type JsonPathSegment = { kind: "key"; key: string } | { kind: "index"; index: number } | { kind: "wildcard" };

function parseJsonPath(rawPath: string): JsonPathSegment[] {
  const path = rawPath.trim();
  if (path === "") {
    throw new Error("JSON Path cannot be empty.");
  }

  const segments: JsonPathSegment[] = [];
  let i = 0;
  const len = path.length;

  // Optional leading root token "$"
  if (path[i] === "$") {
    i += 1;
    if (i === len) {
      return segments;
    }
    if (path[i] === ".") {
      if (path[i + 1] === ".") {
        throw new Error("Unsupported JSON Path syntax: recursive descent '..' is not supported.");
      }
      i += 1;
      if (i === len) {
        throw new Error("Invalid JSON Path: trailing dot '.'.");
      }
    } else if (path[i] !== "[") {
      throw new Error(`Invalid JSON Path near "${path.slice(i)}": expected '.' or '[' after '$'.`);
    }
  } else if (path[i] === ".") {
    if (path[i + 1] === ".") {
      throw new Error("Unsupported JSON Path syntax: recursive descent '..' is not supported.");
    }
    throw new Error("Invalid JSON Path: leading dot '.' is not allowed (use '$.foo' or 'foo').");
  }

  while (i < len) {
    const ch = path[i];

    if (ch === ".") {
      if (path[i + 1] === ".") {
        throw new Error("Unsupported JSON Path syntax: recursive descent '..' is not supported.");
      }
      i += 1;
      if (i === len) {
        throw new Error("Invalid JSON Path: trailing dot '.'.");
      }
      if (path[i] === "[") {
        throw new Error("Invalid JSON Path: unexpected '.[' sequence.");
      }
      continue;
    }

    if (ch === "[") {
      i += 1;
      if (i >= len) {
        throw new Error("Invalid JSON Path: unclosed '[' bracket.");
      }
      const next = path[i];
      if (next === "?") {
        throw new Error("Unsupported JSON Path syntax: filter expressions '[?...]' are not supported.");
      }
      if (next === "*") {
        if (path[i + 1] !== "]") {
          throw new Error("Invalid JSON Path: expected ']' after '*'.");
        }
        segments.push({ kind: "wildcard" });
        i += 2;
        continue;
      }
      if (next === '"' || next === "'") {
        const quote = next;
        i += 1;
        let key = "";
        let closed = false;
        while (i < len) {
          const c = path[i];
          if (c === "\\") {
            if (i + 1 >= len) {
              throw new Error("Invalid JSON Path: trailing backslash in quoted key.");
            }
            key += path[i + 1];
            i += 2;
            continue;
          }
          if (c === quote) {
            closed = true;
            i += 1;
            break;
          }
          key += c;
          i += 1;
        }
        if (!closed) {
          throw new Error("Invalid JSON Path: unclosed quoted key inside brackets.");
        }
        if (path[i] !== "]") {
          throw new Error("Invalid JSON Path: expected ']' after quoted key.");
        }
        segments.push({ kind: "key", key });
        i += 1;
        continue;
      }

      const closeIdx = path.indexOf("]", i);
      if (closeIdx === -1) {
        throw new Error("Invalid JSON Path: unclosed '[' bracket.");
      }
      const inner = path.slice(i, closeIdx);
      if (inner === "") {
        throw new Error("Invalid JSON Path: empty brackets '[]'.");
      }
      if (!/^(0|[1-9]\d*)$/.test(inner)) {
        if (inner.includes(":")) {
          throw new Error(`Unsupported JSON Path syntax: array slice '[${inner}]' is not supported.`);
        }
        throw new Error(`Invalid JSON Path: expected non-negative integer index, '*', or quoted key in '[${inner}]'.`);
      }
      const index = Number(inner);
      if (!Number.isSafeInteger(index)) {
        throw new Error(`Invalid JSON Path: array index '[${inner}]' is out of range.`);
      }
      segments.push({ kind: "index", index });
      i = closeIdx + 1;
      continue;
    }

    // Bare dot key segment
    const start = i;
    while (i < len && path[i] !== "." && path[i] !== "[") {
      if (path[i] === "]" || path[i] === "?" || path[i] === "*") {
        throw new Error(`Invalid JSON Path: unexpected character '${path[i]}' in key segment.`);
      }
      i += 1;
    }
    const key = path.slice(start, i);
    if (key === "") {
      throw new Error(`Invalid JSON Path near "${path.slice(start)}".`);
    }
    segments.push({ kind: "key", key });
  }

  return segments;
}

function formatSegmentLabel(segment: JsonPathSegment): string {
  switch (segment.kind) {
    case "key":
      return segment.key;
    case "index":
      return `[${segment.index}]`;
    case "wildcard":
      return "[*]";
  }
}

function extractByPath(input: string, rawPath: string, missingBehavior: MissingBehavior): ExecutionResult {
  const segments = parseJsonPath(rawPath);
  const parsed = parseJsonInput(input);

  const values: unknown[] = [];
  let skipped = 0;

  function visit(current: unknown, segIndex: number, elementIndex: number): void {
    if (segIndex >= segments.length) {
      values.push(current);
      return;
    }

    const seg = segments[segIndex];

    if (seg.kind === "wildcard") {
      if (!Array.isArray(current)) {
        if (missingBehavior === "strict") {
          throw new Error(`Expected array for "${formatSegmentLabel(seg)}" at element ${elementIndex}.`);
        }
        skipped += 1;
        return;
      }
      for (let idx = 0; idx < current.length; idx += 1) {
        visit(current[idx], segIndex + 1, idx + 1);
      }
      return;
    }

    if (seg.kind === "index") {
      if (!Array.isArray(current) || seg.index >= current.length) {
        if (missingBehavior === "strict") {
          throw new Error(`Missing index ${formatSegmentLabel(seg)} at element ${elementIndex}.`);
        }
        skipped += 1;
        return;
      }
      visit(current[seg.index], segIndex + 1, seg.index + 1);
      return;
    }

    // seg.kind === "key"
    if (current === null || typeof current !== "object" || Array.isArray(current) || !hasOwn(current, seg.key)) {
      if (missingBehavior === "strict") {
        throw new Error(`Missing path segment "${seg.key}" at element ${elementIndex}.`);
      }
      skipped += 1;
      return;
    }
    visit((current as Record<string, unknown>)[seg.key], segIndex + 1, elementIndex);
  }

  visit(parsed, 0, 1);

  const lines = values.map((val) => {
    if (val === null) {
      return "null";
    }
    if (typeof val === "object") {
      return JSON.stringify(val);
    }
    return String(val);
  });

  const warning = skipped > 0 ? `Skipped ${skipped} missing value${skipped === 1 ? "" : "s"}.` : undefined;

  return {
    output: lines.join("\n"),
    message: `Extracted ${values.length} value${values.length === 1 ? "" : "s"}${skipped > 0 ? ` (skipped ${skipped})` : ""}`,
    warning,
  };
}

function isJsonWs(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

function isHexCode(code: number): boolean {
  return (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x46) || (code >= 0x61 && code <= 0x66);
}

function isDigitCode(code: number): boolean {
  return code >= 0x30 && code <= 0x39;
}

/**
 * Lossless strict RFC 8259 scanner: validates JSON and either emits minified raw tokens
 * or extracts top-level array element raw minified strings without number/key-order loss.
 */
function scanJsonLossless(input: string, extractArrayElements: boolean): { minified: string; elements: string[] } {
  const len = input.length;
  let pos = 0;
  const elements: string[] = [];
  let activeParts: string[] = [];
  const rootParts: string[] = [];
  let capturingElement = false;

  const emit = (text: string): void => {
    if (capturingElement) {
      activeParts.push(text);
    } else {
      rootParts.push(text);
    }
  };

  const skipWs = (): void => {
    while (pos < len && isJsonWs(input.charCodeAt(pos))) {
      pos += 1;
    }
  };

  const readString = (): string => {
    const start = pos;
    pos += 1;
    while (pos < len) {
      const code = input.charCodeAt(pos);
      if (code === 0x22) {
        pos += 1;
        return input.slice(start, pos);
      }
      if (code < 0x20) {
        throw new Error(`Unescaped control character in string at position ${pos + 1}`);
      }
      if (code === 0x5c) {
        pos += 1;
        if (pos >= len) {
          throw new Error("Unterminated escape sequence in string");
        }
        const esc = input.charCodeAt(pos);
        if (
          esc === 0x22 ||
          esc === 0x5c ||
          esc === 0x2f ||
          esc === 0x62 ||
          esc === 0x66 ||
          esc === 0x6e ||
          esc === 0x72 ||
          esc === 0x74
        ) {
          pos += 1;
        } else if (esc === 0x75) {
          pos += 1;
          for (let h = 0; h < 4; h += 1) {
            if (pos >= len || !isHexCode(input.charCodeAt(pos))) {
              throw new Error(`Invalid Unicode escape sequence at position ${pos + 1}`);
            }
            pos += 1;
          }
        } else {
          throw new Error(`Invalid escape sequence "\\${input[pos]}" at position ${pos + 1}`);
        }
        continue;
      }
      pos += 1;
    }
    throw new Error("Unterminated string");
  };

  const readNumber = (): string => {
    const start = pos;
    if (input.charCodeAt(pos) === 0x2d) {
      pos += 1;
    }
    if (pos >= len) {
      throw new Error("Unexpected end of number");
    }
    const first = input.charCodeAt(pos);
    if (first === 0x30) {
      pos += 1;
    } else if (first >= 0x31 && first <= 0x39) {
      pos += 1;
      while (pos < len && isDigitCode(input.charCodeAt(pos))) {
        pos += 1;
      }
    } else {
      throw new Error(`Invalid number at position ${pos + 1}`);
    }
    if (pos < len && input.charCodeAt(pos) === 0x2e) {
      pos += 1;
      if (pos >= len || !isDigitCode(input.charCodeAt(pos))) {
        throw new Error(`Expected digit after decimal point at position ${pos + 1}`);
      }
      while (pos < len && isDigitCode(input.charCodeAt(pos))) {
        pos += 1;
      }
    }
    if (pos < len && (input.charCodeAt(pos) === 0x65 || input.charCodeAt(pos) === 0x45)) {
      pos += 1;
      if (pos < len && (input.charCodeAt(pos) === 0x2b || input.charCodeAt(pos) === 0x2d)) {
        pos += 1;
      }
      if (pos >= len || !isDigitCode(input.charCodeAt(pos))) {
        throw new Error(`Expected digit in exponent at position ${pos + 1}`);
      }
      while (pos < len && isDigitCode(input.charCodeAt(pos))) {
        pos += 1;
      }
    }
    return input.slice(start, pos);
  };

  const readLiteral = (lit: string): string => {
    if (!input.startsWith(lit, pos)) {
      throw new Error(`Unexpected token "${input[pos] ?? ""}" at position ${pos + 1}`);
    }
    pos += lit.length;
    return lit;
  };

  const readObject = (): void => {
    pos += 1;
    emit("{");
    skipWs();
    if (pos < len && input.charCodeAt(pos) === 0x7d) {
      pos += 1;
      emit("}");
      return;
    }
    while (true) {
      if (pos >= len || input.charCodeAt(pos) !== 0x22) {
        throw new Error(`Expected object key string at position ${pos + 1}`);
      }
      emit(readString());
      skipWs();
      if (pos >= len || input.charCodeAt(pos) !== 0x3a) {
        throw new Error(`Expected ":" after object key at position ${pos + 1}`);
      }
      pos += 1;
      emit(":");
      skipWs();
      readValue(false);
      skipWs();
      if (pos >= len) {
        throw new Error("Unterminated object");
      }
      const sep = input.charCodeAt(pos);
      if (sep === 0x2c) {
        pos += 1;
        emit(",");
        skipWs();
        continue;
      }
      if (sep === 0x7d) {
        pos += 1;
        emit("}");
        break;
      }
      throw new Error(`Expected "," or "}" in object at position ${pos + 1}`);
    }
  };

  const readArray = (isRootArray: boolean): void => {
    pos += 1;
    emit("[");
    skipWs();
    if (pos < len && input.charCodeAt(pos) === 0x5d) {
      pos += 1;
      emit("]");
      return;
    }
    while (true) {
      if (pos >= len) {
        throw new Error("Unterminated array");
      }
      if (extractArrayElements && isRootArray) {
        activeParts = [];
        capturingElement = true;
        readValue(false);
        capturingElement = false;
        const elem = activeParts.join("");
        elements.push(elem);
        rootParts.push(elem);
      } else {
        readValue(false);
      }
      skipWs();
      if (pos >= len) {
        throw new Error("Unterminated array");
      }
      const sep = input.charCodeAt(pos);
      if (sep === 0x2c) {
        pos += 1;
        emit(",");
        skipWs();
        continue;
      }
      if (sep === 0x5d) {
        pos += 1;
        emit("]");
        break;
      }
      throw new Error(`Expected "," or "]" in array at position ${pos + 1}`);
    }
  };

  const readValue = (isRoot: boolean): void => {
    if (pos >= len) {
      throw new Error("Unexpected end of JSON input");
    }
    const code = input.charCodeAt(pos);
    if (code === 0x7b) {
      readObject();
      return;
    }
    if (code === 0x5b) {
      readArray(isRoot);
      return;
    }
    if (code === 0x22) {
      emit(readString());
      return;
    }
    if (code === 0x2d || isDigitCode(code)) {
      emit(readNumber());
      return;
    }
    if (code === 0x74) {
      emit(readLiteral("true"));
      return;
    }
    if (code === 0x66) {
      emit(readLiteral("false"));
      return;
    }
    if (code === 0x6e) {
      emit(readLiteral("null"));
      return;
    }
    throw new Error(`Unexpected token "${input[pos]}" at position ${pos + 1}`);
  };

  skipWs();
  if (pos >= len) {
    throw new Error("Unexpected end of JSON input");
  }
  if (extractArrayElements && input.charCodeAt(pos) !== 0x5b) {
    throw new Error("Array to JSONL expects a JSON array at the root.");
  }
  readValue(true);
  skipWs();
  if (pos < len) {
    throw new Error(`Unexpected token "${input[pos]}" at position ${pos + 1}`);
  }
  return { minified: rootParts.join(""), elements };
}

function arrayToJsonl(input: string): ExecutionResult {
  const { elements } = scanJsonLossless(input, true);
  if (elements.length === 0) {
    return { output: "", message: "Converted 0 items to JSONL" };
  }
  return {
    output: elements.join("\n"),
    message: `Converted ${elements.length} item${elements.length === 1 ? "" : "s"} to JSONL`,
  };
}

function jsonlToArray(input: string, onError: JsonlErrorMode): ExecutionResult {
  const lines = input.split(/\r?\n/);
  const items: string[] = [];
  const errors: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === "") {
      continue;
    }
    const lineNumber = i + 1;
    try {
      const { minified } = scanJsonLossless(line, false);
      items.push(minified);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      if (onError === "skip") {
        errors.push(`line ${lineNumber}: ${detail}`);
        continue;
      }
      throw new Error(`Invalid JSON on line ${lineNumber}: ${detail}`);
    }
  }

  const output = items.length === 0 ? "[]" : `[\n  ${items.join(",\n  ")}\n]`;
  const message =
    errors.length > 0
      ? `Converted ${items.length} line${items.length === 1 ? "" : "s"} to JSON array (skipped ${errors.length} invalid)`
      : `Converted ${items.length} line${items.length === 1 ? "" : "s"} to JSON array`;
  return errors.length > 0
    ? {
        output,
        message,
        warning: `Skipped ${errors.length} invalid JSONL line${errors.length === 1 ? "" : "s"}: ${errors.join("; ")}`,
      }
    : { output, message };
}

function splitKeyWords(key: string): string[] {
  return key
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .filter(Boolean);
}

function convertKeyCase(key: string, targetCase: RenameTargetCase): string {
  const words = splitKeyWords(key);
  if (words.length === 0) {
    return key;
  }
  switch (targetCase) {
    case "camelCase":
      return words
        .map((w, idx) => (idx === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
        .join("");
    case "PascalCase":
      return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join("");
    case "snake_case":
      return words.map((w) => w.toLowerCase()).join("_");
    case "kebab-case":
      return words.map((w) => w.toLowerCase()).join("-");
  }
}

function parseMaxDepth(raw: string | number | undefined): number {
  if (raw === undefined || String(raw).trim() === "") {
    return Number.POSITIVE_INFINITY;
  }
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) {
    throw new Error("Max depth must be a non-negative integer.");
  }
  return Number(str);
}

interface RenameRule {
  sourceSegments: string[];
  targetKey: string;
}

function parseRenameRules(raw: string | undefined): RenameRule[] {
  if (!raw || raw.trim() === "") {
    return [];
  }
  const rules: RenameRule[] = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }
    const arrowIdx = trimmed.indexOf("->");
    if (arrowIdx < 0) {
      throw new Error(`Invalid rename rule on line ${i + 1}: expected "source -> target".`);
    }
    const sourceRaw = trimmed
      .slice(0, arrowIdx)
      .trim()
      .replace(/^\$\.?/, "");
    const targetRaw = trimmed
      .slice(arrowIdx + 2)
      .trim()
      .replace(/^\$\.?/, "");
    const sourceSegments = sourceRaw
      .split(".")
      .map((s) => s.trim())
      .filter(Boolean);
    const targetSegments = targetRaw
      .split(".")
      .map((s) => s.trim())
      .filter(Boolean);
    if (sourceSegments.length === 0 || targetSegments.length === 0) {
      throw new Error(`Invalid rename rule on line ${i + 1}: source and target paths cannot be empty.`);
    }
    const targetKey = targetSegments[targetSegments.length - 1];
    if (targetKey === "*" || targetKey === "**") {
      throw new Error(`Invalid rename rule on line ${i + 1}: target key name cannot be a wildcard.`);
    }
    if (!isSafeKey(targetKey)) {
      throw new Error(`Unsafe target key "${targetKey}" in rename rule on line ${i + 1}.`);
    }
    rules.push({ sourceSegments, targetKey });
  }
  return rules;
}

function matchPathPattern(pattern: readonly string[], actual: readonly string[]): boolean {
  const m = pattern.length;
  const n = actual.length;
  const dp: boolean[][] = Array.from({ length: m + 1 }, () => Array<boolean>(n + 1).fill(false));
  dp[0][0] = true;
  for (let i = 1; i <= m; i += 1) {
    if (pattern[i - 1] === "**") {
      dp[i][0] = dp[i - 1][0];
    }
  }
  for (let i = 1; i <= m; i += 1) {
    const p = pattern[i - 1];
    for (let j = 1; j <= n; j += 1) {
      if (p === "**") {
        dp[i][j] = dp[i - 1][j] || dp[i][j - 1];
      } else if (p === "*" || p === actual[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      }
    }
  }
  return dp[m][n];
}

function renameJsonKeys(
  input: string,
  targetCase: RenameTargetCase,
  rawMaxDepth: string | number | undefined,
  rawRenameRules?: string,
): ExecutionResult {
  const parsed = parseJsonInput(input);
  const maxDepth = parseMaxDepth(rawMaxDepth);
  const rules = parseRenameRules(rawRenameRules);
  const useRules = rules.length > 0;
  let renamedCount = 0;
  const collisions: string[] = [];

  const resolveKeyName = (key: string, keyPath: string[]): string => {
    if (!useRules) {
      return convertKeyCase(key, targetCase);
    }
    const fullPath = [...keyPath, key];
    for (const rule of rules) {
      if (matchPathPattern(rule.sourceSegments, fullPath)) {
        return rule.targetKey;
      }
    }
    return key;
  };

  const transform = (value: unknown, depth: number, displayPath: string, keyPath: string[]): unknown => {
    if (Array.isArray(value)) {
      return value.map((item, idx) => transform(item, depth, `${displayPath}[${idx}]`, keyPath));
    }
    if (!isPlainObject(value)) {
      return value;
    }

    const keys = Object.keys(value);
    const shouldRename = depth < maxDepth;
    const mapping = new Map<string, string[]>();
    const resolvedKeys = new Map<string, string>();
    const out: Record<string, unknown> = {};

    for (const key of keys) {
      if (!isSafeKey(key)) {
        throw new Error(`Unsafe key "${key}" is not allowed.`);
      }
      const nextKey = shouldRename ? resolveKeyName(key, keyPath) : key;
      if (!isSafeKey(nextKey)) {
        throw new Error(`Unsafe renamed key "${nextKey}" is not allowed.`);
      }
      resolvedKeys.set(key, nextKey);
      const list = mapping.get(nextKey);
      if (list) {
        list.push(key);
      } else {
        mapping.set(nextKey, [key]);
      }
    }

    for (const [nextKey, sources] of mapping) {
      if (sources.length > 1) {
        collisions.push(
          `${displayPath || "$"}: ${sources.map((s) => JSON.stringify(s)).join(" & ")} → ${JSON.stringify(nextKey)}`,
        );
      }
    }

    for (const key of keys) {
      const nextKey = resolvedKeys.get(key) ?? key;
      if (nextKey !== key) {
        renamedCount += 1;
      }
      const childDisplayPath = displayPath ? `${displayPath}.${nextKey}` : nextKey;
      const childKeyPath = [...keyPath, key];
      setSafeProperty(out, nextKey, transform(value[key], depth + 1, childDisplayPath, childKeyPath));
    }

    return out;
  };

  const result = transform(parsed, 0, "", []);
  if (collisions.length > 0) {
    throw new Error(
      `Key name collision${collisions.length === 1 ? "" : "s"} detected before renaming: ${collisions.join("; ")}`,
    );
  }

  return {
    output: JSON.stringify(result, null, 2),
    message: useRules
      ? `Renamed ${renamedCount} key${renamedCount === 1 ? "" : "s"} using ${rules.length} rule${rules.length === 1 ? "" : "s"}`
      : `Renamed ${renamedCount} key${renamedCount === 1 ? "" : "s"} to ${targetCase}`,
  };
}

function unescapeSeparator(raw: string | undefined): string {
  if (!raw) {
    return "\n";
  }
  return raw.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\t/g, "\t");
}

function extractAllKeys(input: string, rawSeparator?: string): ExecutionResult {
  const parsed = parseJsonInput(input);
  const seen = new Set<string>();

  const visit = (value: unknown, prefix: string): void => {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        const next = prefix ? `${prefix}.${i}` : String(i);
        seen.add(next);
        visit(value[i], next);
      }
      return;
    }
    if (isPlainObject(value)) {
      for (const key of Object.keys(value)) {
        const next = prefix ? `${prefix}.${key}` : key;
        seen.add(next);
        visit(value[key], next);
      }
    }
  };

  visit(parsed, "");
  const keys = Array.from(seen);
  const separator = unescapeSeparator(rawSeparator);
  return {
    output: keys.join(separator),
    message: `Extracted ${keys.length} key${keys.length === 1 ? "" : "s"}`,
  };
}

function explodeArrayField(
  input: string,
  rawPath: string,
  emptyArrayPolicy: EmptyArrayPolicy,
  outputFormat: ExplodeOutputFormat,
  missingBehavior: MissingBehavior,
): ExecutionResult {
  const cleanedPath = rawPath.trim().replace(/^\$\.?/, "");
  if (!cleanedPath) {
    throw new Error("Array field path cannot be empty.");
  }
  const segments = cleanedPath.split(".").filter(Boolean);
  for (const seg of segments) {
    if (!isSafeKey(seg)) {
      throw new Error(`Unsafe key "${seg}" is not allowed.`);
    }
  }

  const parsed = parseJsonInput(input);
  let parents: Record<string, unknown>[];
  if (Array.isArray(parsed)) {
    for (let i = 0; i < parsed.length; i += 1) {
      if (!isPlainObject(parsed[i])) {
        throw new Error(`Explode Array expects an object or an array of objects (element ${i} is not an object).`);
      }
    }
    parents = parsed as Record<string, unknown>[];
  } else if (isPlainObject(parsed)) {
    parents = [parsed];
  } else {
    throw new Error("Explode Array expects a JSON object or an array of objects.");
  }

  const fieldKey = segments.join(".");
  const rows: Record<string, unknown>[] = [];
  let skippedMissing = 0;

  for (let rowIdx = 0; rowIdx < parents.length; rowIdx += 1) {
    const parent = parents[rowIdx];
    const baseRow: Record<string, unknown> = {};

    // Copy top-level parent fields except the root segment when nested/targeted
    for (const [k, v] of Object.entries(parent)) {
      if (k === segments[0] && segments.length > 1 && isPlainObject(v)) {
        continue;
      }
      if (k === segments[0] && segments.length === 1) {
        continue;
      }
      setSafeProperty(baseRow, k, v);
    }

    // Walk nested path, collecting intermediate sibling scalar fields as dotted keys
    let cursor: unknown = parent;
    let missing = false;
    for (let s = 0; s < segments.length; s += 1) {
      const seg = segments[s];
      if (!isPlainObject(cursor) || !hasOwn(cursor, seg)) {
        missing = true;
        break;
      }
      if (s < segments.length - 1) {
        const nextVal = cursor[seg];
        if (!isPlainObject(nextVal)) {
          missing = true;
          break;
        }
        const prefix = segments.slice(0, s + 1).join(".");
        for (const [k, v] of Object.entries(nextVal)) {
          if (k === segments[s + 1]) {
            continue;
          }
          setSafeProperty(baseRow, `${prefix}.${k}`, v);
        }
        cursor = nextVal;
      } else {
        cursor = cursor[seg];
      }
    }

    if (missing || !Array.isArray(cursor)) {
      if (missingBehavior === "strict") {
        throw new Error(`Row ${rowIdx + 1}: field "${fieldKey}" is missing or not an array.`);
      }
      skippedMissing += 1;
      continue;
    }

    if (cursor.length === 0) {
      if (emptyArrayPolicy === "skip") {
        continue;
      }
      const emptyRow: Record<string, unknown> = { ...baseRow };
      setSafeProperty(emptyRow, fieldKey, emptyArrayPolicy === "keepNull" ? null : []);
      rows.push(emptyRow);
      continue;
    }

    for (const item of cursor) {
      const explodedRow: Record<string, unknown> = { ...baseRow };
      setSafeProperty(explodedRow, fieldKey, item);
      rows.push(explodedRow);
    }
  }

  let output: string;
  if (outputFormat === "jsonl") {
    output = rows.map((row) => JSON.stringify(row)).join("\n");
  } else if (outputFormat === "csv") {
    output = rows.length === 0 ? "" : jsonToCsv(JSON.stringify(rows)).output;
  } else {
    output = JSON.stringify(rows, null, 2);
  }

  const warning =
    skippedMissing > 0
      ? `Skipped ${skippedMissing} row${skippedMissing === 1 ? "" : "s"} where "${fieldKey}" was missing or not an array.`
      : undefined;

  return {
    output,
    message: `Exploded into ${rows.length} row${rows.length === 1 ? "" : "s"} (${outputFormat.toUpperCase()})`,
    warning,
  };
}

export function transformJsonTools(
  input: string,
  mode: JsonTransformMode,
  options: JsonTransformOptions = {},
): ExecutionResult {
  if (input.trim() === "") {
    return { output: "", message: "Empty input" };
  }

  switch (mode) {
    case "flatten":
      return flattenJson(input);
    case "unflatten":
      return unflattenJson(input);
    case "jsonToCsv":
      return jsonToCsv(input);
    case "csvToJson":
      return csvToJson(input);
    case "jsonToTypeScript":
      return jsonToTypeScript(input);
    case "extractPath":
      return extractByPath(input, options.path ?? "", options.missingBehavior ?? "skip");
    case "arrayToJsonl":
      return arrayToJsonl(input);
    case "jsonlToArray":
      return jsonlToArray(input, options.onError ?? "stop");
    case "renameKeys":
      return renameJsonKeys(input, options.targetCase ?? "camelCase", options.maxDepth, options.renameRules);
    case "explodeArray":
      return explodeArrayField(
        input,
        options.path ?? "",
        options.emptyArrayPolicy ?? "skip",
        options.outputFormat ?? "json",
        options.missingBehavior ?? "skip",
      );
    case "extractKeys":
      return extractAllKeys(input, options.keySeparator);
  }
}
