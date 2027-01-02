import { parseCsvRows } from "./csv";
import { ExecutionResult } from "../types";

export type DataTypeInputFormat = "auto" | "json" | "csv";
export type DataTypeTarget = "string" | "number" | "boolean" | "date";
export type DataTypeErrorMode = "strict" | "keep";

export interface ConvertDataTypesOptions {
  inputFormat?: DataTypeInputFormat;
  schema: string;
  onError?: DataTypeErrorMode;
  customNullValues?: string;
}

interface ParsedNullRules {
  globalNulls: Set<string>;
  columnNulls: Map<string, Set<string>>;
}

function parseCustomNullValues(raw: string | undefined): ParsedNullRules {
  const globalNulls = new Set<string>();
  const columnNulls = new Map<string, Set<string>>();
  if (!raw || !raw.trim()) {
    return { globalNulls, columnNulls };
  }
  for (const part of raw.split(",")) {
    const token = part.trim();
    if (!token) {
      continue;
    }
    const colonIdx = token.indexOf(":");
    if (colonIdx > 0 && colonIdx < token.length - 1) {
      const col = token.slice(0, colonIdx).trim();
      const val = token.slice(colonIdx + 1).trim();
      if (col && val && !UNSAFE_KEYS.has(col)) {
        let set = columnNulls.get(col);
        if (!set) {
          set = new Set<string>();
          columnNulls.set(col, set);
        }
        set.add(val);
        continue;
      }
    }
    globalNulls.add(token);
  }
  return { globalNulls, columnNulls };
}

function isCustomNullValue(value: unknown, field: string, rules: ParsedNullRules): boolean {
  if (typeof value !== "string") {
    return false;
  }
  const trimmed = value.trim();
  if (rules.columnNulls.get(field)?.has(trimmed)) {
    return true;
  }
  return rules.globalNulls.has(trimmed);
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const VALID_TYPES = new Set<DataTypeTarget>(["string", "number", "boolean", "date"]);
const INTEGER_STRING_RE = /^[+-]?\d+$/;
const NUMBER_STRING_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const UNIX_SECONDS_RE = /^-?\d{10}$/;
const UNIX_MS_RE = /^-?\d{13}$/;

const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function setSafeProperty(target: Record<string, unknown>, key: string, value: unknown): void {
  if (UNSAFE_KEYS.has(key)) {
    throw new Error(`Unsafe field name "${key}" is not allowed.`);
  }
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

function parseSchema(rawSchema: string): Map<string, DataTypeTarget> {
  const trimmed = rawSchema.trim();
  if (trimmed === "") {
    throw new Error('Schema cannot be empty (example: "age:number,active:boolean,joined:date,code:string").');
  }

  const schema = new Map<string, DataTypeTarget>();
  for (const part of trimmed.split(",")) {
    const entry = part.trim();
    if (entry === "") {
      continue;
    }
    const colonIdx = entry.indexOf(":");
    if (colonIdx <= 0 || colonIdx === entry.length - 1) {
      throw new Error(`Invalid schema entry "${entry}". Expected "field:type".`);
    }
    const field = entry.slice(0, colonIdx).trim();
    const typeName = entry
      .slice(colonIdx + 1)
      .trim()
      .toLowerCase();
    if (!field || UNSAFE_KEYS.has(field)) {
      throw new Error(`Invalid schema field name "${field}".`);
    }
    if (!VALID_TYPES.has(typeName as DataTypeTarget)) {
      throw new Error(
        `Unsupported target type "${typeName}" for field "${field}". Supported types: string, number, boolean, date.`,
      );
    }
    if (schema.has(field)) {
      throw new Error(`Duplicate field "${field}" in schema.`);
    }
    schema.set(field, typeName as DataTypeTarget);
  }

  if (schema.size === 0) {
    throw new Error("Schema must contain at least one field:type entry.");
  }
  return schema;
}

/**
 * Scans raw JSON text for integer literals outside strings that lose precision
 * when parsed into IEEE-754 doubles (i.e. outside Number.MIN_SAFE_INTEGER..MAX_SAFE_INTEGER).
 */
function findUnsafeJsonIntegers(rawJson: string): string[] {
  const unsafe: string[] = [];
  let i = 0;
  const len = rawJson.length;
  let inString = false;

  while (i < len) {
    const ch = rawJson[i];
    if (inString) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      i += 1;
      continue;
    }
    if (ch === '"') {
      inString = true;
      i += 1;
      continue;
    }
    if (ch === "-" || (ch >= "0" && ch <= "9")) {
      const start = i;
      if (ch === "-") {
        i += 1;
      }
      while (i < len && rawJson[i] >= "0" && rawJson[i] <= "9") {
        i += 1;
      }
      const isFloatOrExp = i < len && (rawJson[i] === "." || rawJson[i] === "e" || rawJson[i] === "E");
      if (isFloatOrExp) {
        while (i < len && /[0-9.eE+-]/.test(rawJson[i])) {
          i += 1;
        }
        continue;
      }
      const literal = rawJson.slice(start, i);
      if (INTEGER_STRING_RE.test(literal)) {
        const big = BigInt(literal);
        if (big < MIN_SAFE_BIGINT || big > MAX_SAFE_BIGINT) {
          unsafe.push(literal);
        }
      }
      continue;
    }
    i += 1;
  }

  return unsafe;
}

function parseJsonRecords(input: string): { records: Record<string, unknown>[]; unsafeLiterals: string[] } {
  const unsafeLiterals = findUnsafeJsonIntegers(input);
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON: ${detail}`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error("JSON input must be an array of objects.");
  }
  const records: Record<string, unknown>[] = [];
  for (let i = 0; i < parsed.length; i += 1) {
    if (!isPlainObject(parsed[i])) {
      throw new Error(`JSON array element at index ${i} (row ${i + 1}) is not an object.`);
    }
    records.push(parsed[i] as Record<string, unknown>);
  }
  return { records, unsafeLiterals };
}

function parseCsvObjects(input: string): Record<string, unknown>[] {
  const rows = parseCsvRows(input).map((r) => r.fields);
  while (rows.length > 0) {
    const last = rows[rows.length - 1];
    if (last.length === 1 && last[0] === "") {
      rows.pop();
    } else {
      break;
    }
  }
  if (rows.length === 0) {
    return [];
  }

  const headers = rows[0];
  const records: Record<string, unknown>[] = [];
  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    if (row.length === 1 && row[0] === "" && headers.length > 1) {
      continue;
    }
    const obj: Record<string, unknown> = {};
    const colCount = Math.max(headers.length, row.length);
    for (let c = 0; c < colCount; c += 1) {
      const header = c < headers.length && headers[c] !== "" ? headers[c] : `column_${c + 1}`;
      if (UNSAFE_KEYS.has(header)) {
        throw new Error(`Unsafe column header "${header}" is not allowed.`);
      }
      setSafeProperty(obj, header, c < row.length ? row[c] : "");
    }
    records.push(obj);
  }
  return records;
}

function convertFieldValue(
  value: unknown,
  targetType: DataTypeTarget,
  field: string,
  rowNumber: number,
  nullRules?: ParsedNullRules,
): { converted?: unknown; error?: string } {
  // Preserve explicit null without coercion
  if (value === null) {
    return { converted: null };
  }
  if (nullRules && isCustomNullValue(value, field, nullRules)) {
    return { converted: null };
  }

  switch (targetType) {
    case "string": {
      if (typeof value === "string") {
        return { converted: value };
      }
      if (typeof value === "number") {
        if (!Number.isFinite(value)) {
          return {
            error: `Row ${rowNumber}, field "${field}": non-finite number cannot be converted safely to string.`,
          };
        }
        if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
          return {
            error: `Row ${rowNumber}, field "${field}": unsafe integer precision loss detected for value ${value}.`,
          };
        }
        return { converted: String(value) };
      }
      if (typeof value === "boolean") {
        return { converted: String(value) };
      }
      return { converted: JSON.stringify(value) };
    }

    case "number": {
      if (typeof value === "number") {
        if (!Number.isFinite(value)) {
          return { error: `Row ${rowNumber}, field "${field}": "${value}" is not a finite number.` };
        }
        if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
          return {
            error: `Row ${rowNumber}, field "${field}": unsafe integer precision loss for value ${value} (outside Number.MAX_SAFE_INTEGER).`,
          };
        }
        return { converted: value };
      }
      if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed === "") {
          return { error: `Row ${rowNumber}, field "${field}": empty string "" cannot be converted to number.` };
        }
        if (!NUMBER_STRING_RE.test(trimmed)) {
          return { error: `Row ${rowNumber}, field "${field}": "${value}" is not a valid number.` };
        }
        if (INTEGER_STRING_RE.test(trimmed)) {
          const big = BigInt(trimmed);
          if (big < MIN_SAFE_BIGINT || big > MAX_SAFE_BIGINT) {
            return {
              error: `Row ${rowNumber}, field "${field}": unsafe integer precision loss converting "${trimmed}" to JavaScript number.`,
            };
          }
        }
        const num = Number(trimmed);
        if (!Number.isFinite(num)) {
          return { error: `Row ${rowNumber}, field "${field}": "${value}" overflows finite number range.` };
        }
        return { converted: num };
      }
      return {
        error: `Row ${rowNumber}, field "${field}": value ${JSON.stringify(value)} cannot be converted to number.`,
      };
    }

    case "boolean": {
      if (typeof value === "boolean") {
        return { converted: value };
      }
      if (typeof value === "number") {
        if (value === 1) {
          return { converted: true };
        }
        if (value === 0) {
          return { converted: false };
        }
        return {
          error: `Row ${rowNumber}, field "${field}": numeric value ${value} cannot be converted to boolean (expected 0 or 1).`,
        };
      }
      if (typeof value === "string") {
        const lower = value.trim().toLowerCase();
        if (lower === "") {
          return { error: `Row ${rowNumber}, field "${field}": empty string "" cannot be converted to boolean.` };
        }
        if (lower === "true" || lower === "1" || lower === "yes") {
          return { converted: true };
        }
        if (lower === "false" || lower === "0" || lower === "no") {
          return { converted: false };
        }
        return { error: `Row ${rowNumber}, field "${field}": "${value}" is not a valid boolean.` };
      }
      return {
        error: `Row ${rowNumber}, field "${field}": value ${JSON.stringify(value)} cannot be converted to boolean.`,
      };
    }

    case "date": {
      if (typeof value === "number") {
        if (!Number.isFinite(value)) {
          return { error: `Row ${rowNumber}, field "${field}": "${value}" is not a valid date timestamp.` };
        }
        const text = String(value);
        if (UNIX_SECONDS_RE.test(text)) {
          return { converted: new Date(value * 1000).toISOString() };
        }
        if (UNIX_MS_RE.test(text)) {
          return { converted: new Date(value).toISOString() };
        }
        return {
          error: `Row ${rowNumber}, field "${field}": numeric value ${value} is not a recognized unix timestamp (10 or 13 digits).`,
        };
      }
      if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed === "") {
          return { error: `Row ${rowNumber}, field "${field}": empty string "" cannot be converted to date.` };
        }
        if (UNIX_SECONDS_RE.test(trimmed)) {
          return { converted: new Date(Number(trimmed) * 1000).toISOString() };
        }
        if (UNIX_MS_RE.test(trimmed)) {
          return { converted: new Date(Number(trimmed)).toISOString() };
        }
        const dateOnly = ISO_DATE_ONLY_RE.exec(trimmed);
        if (dateOnly) {
          const year = Number(dateOnly[1]);
          const month = Number(dateOnly[2]);
          const day = Number(dateOnly[3]);
          const dt = new Date(Date.UTC(year, month - 1, day));
          if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
            return { error: `Row ${rowNumber}, field "${field}": invalid calendar date "${value}".` };
          }
          return { converted: dt.toISOString() };
        }
        if (!/[-/:T\s]/.test(trimmed)) {
          return { error: `Row ${rowNumber}, field "${field}": "${value}" is not a valid date.` };
        }
        const ts = Date.parse(trimmed);
        if (Number.isNaN(ts)) {
          return { error: `Row ${rowNumber}, field "${field}": "${value}" is not a valid date.` };
        }
        return { converted: new Date(ts).toISOString() };
      }
      return {
        error: `Row ${rowNumber}, field "${field}": value ${JSON.stringify(value)} cannot be converted to date.`,
      };
    }
  }
}

export function convertDataTypes(input: string, options: ConvertDataTypesOptions): ExecutionResult {
  if (input.trim() === "") {
    return { output: "", message: "Empty input" };
  }

  const schema = parseSchema(options.schema);
  const nullRules = parseCustomNullValues(options.customNullValues);
  const inputFormat = options.inputFormat ?? "auto";
  const onError = options.onError ?? "strict";

  const resolvedFormat: "json" | "csv" =
    inputFormat === "auto"
      ? input.trimStart().startsWith("[") || input.trimStart().startsWith("{")
        ? "json"
        : "csv"
      : inputFormat;

  const warnings: string[] = [];
  let records: Record<string, unknown>[];

  if (resolvedFormat === "json") {
    const parsed = parseJsonRecords(input);
    records = parsed.records;
    if (parsed.unsafeLiterals.length > 0) {
      const msg = `Unsafe integer precision loss in raw JSON literal(s): ${parsed.unsafeLiterals.join(", ")}. Quote large integers as strings to avoid IEEE-754 drift.`;
      if (onError === "strict") {
        throw new Error(msg);
      }
      warnings.push(msg);
    }
  } else {
    records = parseCsvObjects(input);
  }

  const outputRecords: Record<string, unknown>[] = [];
  let convertedCount = 0;

  for (let r = 0; r < records.length; r += 1) {
    const row = records[r];
    const rowNumber = r + 1;
    const outRow: Record<string, unknown> = {};

    for (const [key, val] of Object.entries(row)) {
      const targetType = schema.get(key);
      if (!targetType) {
        setSafeProperty(outRow, key, val);
        continue;
      }
      if (!hasOwn(row, key)) {
        continue;
      }
      const res = convertFieldValue(val, targetType, key, rowNumber, nullRules);
      if (res.error) {
        if (onError === "strict") {
          throw new Error(res.error);
        }
        warnings.push(res.error);
        setSafeProperty(outRow, key, val);
      } else {
        setSafeProperty(outRow, key, res.converted);
        if (val !== null) {
          convertedCount += 1;
        }
      }
    }

    outputRecords.push(outRow);
  }

  return {
    output: JSON.stringify(outputRecords, null, 2),
    message: `Converted ${convertedCount} field value${convertedCount === 1 ? "" : "s"} across ${outputRecords.length} record${outputRecords.length === 1 ? "" : "s"}`,
    warning: warnings.length > 0 ? warnings.join(" ") : undefined,
  };
}
