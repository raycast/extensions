import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export type TableFormat = "csv" | "tsv" | "jsonl" | "parquet";
export type InferredType =
  "int" | "float" | "bool" | "date" | "uuid" | "email" | "string";

export interface ColumnSchema {
  name: string;
  type: InferredType;
  nullCount: number;
  nonNullCount: number;
  distinctCount: number;
  sampleValues: string[];
  rawType?: string;
  jsonSchemaTypes?: string[];
  jsonSchemaFormat?: string;
  hasMissing?: boolean;
  hasExplicitNull?: boolean;
}

export interface TableInspectionResult {
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  format: TableFormat;
  delimiter?: string;
  rowCount: number | null;
  rowCountEstimated: boolean;
  sampledRowCount: number;
  columnCount: number;
  columns: ColumnSchema[];
  sampleRows: string[][];
  notes: string[];
}

export interface DiscoveredFile {
  filePath: string;
  fileName: string;
  directory: string;
  sizeBytes: number;
  mtimeMs: number;
  format: TableFormat;
  source: "finder" | "recent";
}

export const SUPPORTED_EXTENSIONS = new Set([
  ".csv",
  ".tsv",
  ".jsonl",
  ".ndjson",
  ".parquet",
]);
export const SAMPLE_BYTE_BUDGET = 256 * 1024;
export const LINE_COUNT_BYTE_BUDGET = 8 * 1024 * 1024;
export const MAX_PARQUET_FOOTER_BYTES = 4 * 1024 * 1024;
export const PREVIEW_ROW_LIMIT = 10;

const NULL_TOKENS = new Set(["", "null", "nil", "na", "n/a", "none", "nan"]);
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const INT_RE = /^[+-]?(?:0|[1-9]\d*)$/;
const FLOAT_RE =
  /^[+-]?(?:(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?|\d+[eE][+-]?\d+)$/;
const ISO_DATE_ONLY_RE = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const ISO_DATETIME_RFC3339_RE =
  /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])[Tt](?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:[Zz]|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const ISO_DATE_RE =
  /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/;
const SLASH_DATE_RE = /^\d{4}\/(?:0[1-9]|1[0-2])\/(?:0[1-9]|[12]\d|3[01])$/;

export function getFormatFromPath(filePath: string): TableFormat | null {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".csv") return "csv";
  if (ext === ".tsv") return "tsv";
  if (ext === ".jsonl" || ext === ".ndjson") return "jsonl";
  if (ext === ".parquet") return "parquet";
  return null;
}

export function isSupportedTableFile(filePath: string): boolean {
  return SUPPORTED_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function classifyScalarValue(raw: string): InferredType | null {
  const trimmed = raw.trim();
  if (NULL_TOKENS.has(trimmed.toLowerCase())) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (lower === "true" || lower === "false") {
    return "bool";
  }
  if (UUID_RE.test(trimmed)) {
    return "uuid";
  }
  if (EMAIL_RE.test(trimmed)) {
    return "email";
  }
  if (INT_RE.test(trimmed)) {
    return "int";
  }
  if (FLOAT_RE.test(trimmed)) {
    return "float";
  }
  if (ISO_DATE_RE.test(trimmed) || SLASH_DATE_RE.test(trimmed)) {
    return "date";
  }
  return "string";
}

export function inferColumnSchema(
  name: string,
  values: string[],
): ColumnSchema {
  let nullCount = 0;
  let nonNullCount = 0;
  let inferred: InferredType | null = null;
  const distinct = new Set<string>();
  const sampleValues: string[] = [];

  for (const raw of values) {
    const trimmed = raw.trim();
    const detected = classifyScalarValue(trimmed);
    if (detected === null) {
      nullCount++;
      continue;
    }
    nonNullCount++;
    distinct.add(trimmed);
    if (sampleValues.length < 3 && !sampleValues.includes(trimmed)) {
      sampleValues.push(
        trimmed.length > 48 ? `${trimmed.slice(0, 45)}...` : trimmed,
      );
    }

    if (inferred === null) {
      inferred = detected;
    } else if (inferred !== detected) {
      if (
        (inferred === "int" && detected === "float") ||
        (inferred === "float" && detected === "int")
      ) {
        inferred = "float";
      } else {
        inferred = "string";
      }
    }
  }

  return {
    name,
    type: inferred ?? "string",
    nullCount,
    nonNullCount,
    distinctCount: distinct.size,
    sampleValues,
  };
}

export function parseDelimitedText(
  text: string,
  delimiter: string,
  dropTrailingPartialRecord = false,
): string[][] {
  const cleanText = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];

    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (cleanText[i + 1] === "\n") {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Drop trailing empty line from final newline
  while (
    rows.length > 0 &&
    rows[rows.length - 1].length === 1 &&
    rows[rows.length - 1][0] === ""
  ) {
    rows.pop();
  }

  if (dropTrailingPartialRecord && rows.length > 1) {
    rows.pop();
  }

  return rows;
}

export function detectDelimiter(sampleText: string): string {
  const candidates = [",", ";", "\t"];
  let bestDelimiter = ",";
  let bestScore = -1;

  for (const delim of candidates) {
    const parsed = parseDelimitedText(
      sampleText.slice(0, 8192),
      delim,
      true,
    ).slice(0, 12);
    if (parsed.length === 0) continue;
    const widths = parsed.map((r) => r.length);
    const firstWidth = widths[0];
    if (firstWidth <= 1) continue;

    const matchingRows = widths.filter((w) => w === firstWidth).length;
    const consistency = matchingRows / widths.length;
    const score = consistency * 100 + Math.min(firstWidth, 50);

    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

function countDelimitedRecordsBounded(
  fd: number,
  fileSizeBytes: number,
  delimiter: string,
  byteBudget = LINE_COUNT_BYTE_BUDGET,
): { recordCount: number; estimated: boolean } {
  if (fileSizeBytes === 0) {
    return { recordCount: 0, estimated: false };
  }

  const delimByte = delimiter.charCodeAt(0);
  const scanLimit = Math.min(fileSizeBytes, byteBudget);
  const chunkSize = 64 * 1024;
  const buf = Buffer.allocUnsafe(chunkSize);
  let offset = 0;
  let recordCount = 0;
  let inQuotes = false;
  let sawQuoteClose = false;
  let atFieldStart = true;
  let recordHasContent = false;
  let pendingCR = false;

  while (offset < scanLimit) {
    const toRead = Math.min(chunkSize, scanLimit - offset);
    const bytesRead = fs.readSync(fd, buf, 0, toRead, offset);
    if (bytesRead <= 0) break;

    let startIdx = 0;
    if (
      offset === 0 &&
      bytesRead >= 3 &&
      buf[0] === 0xef &&
      buf[1] === 0xbb &&
      buf[2] === 0xbf
    ) {
      startIdx = 3;
    }

    for (let i = startIdx; i < bytesRead; i++) {
      const b = buf[i];

      if (inQuotes) {
        if (sawQuoteClose) {
          if (b === 0x22) {
            // Escaped double quote ""
            sawQuoteClose = false;
            continue;
          }
          // Quote ended on previous byte; fall through to process current byte
          inQuotes = false;
          sawQuoteClose = false;
        } else {
          if (b === 0x22) {
            sawQuoteClose = true;
          }
          continue;
        }
      }

      if (pendingCR) {
        pendingCR = false;
        if (b === 0x0a) {
          continue;
        }
      }

      if (b === 0x22 && atFieldStart) {
        inQuotes = true;
        atFieldStart = false;
        recordHasContent = true;
      } else if (b === delimByte) {
        atFieldStart = true;
        recordHasContent = true;
      } else if (b === 0x0d) {
        if (recordHasContent || !atFieldStart) {
          recordCount++;
        }
        pendingCR = true;
        atFieldStart = true;
        recordHasContent = false;
      } else if (b === 0x0a) {
        if (recordHasContent || !atFieldStart) {
          recordCount++;
        }
        atFieldStart = true;
        recordHasContent = false;
      } else {
        atFieldStart = false;
        recordHasContent = true;
      }
    }

    offset += bytesRead;
  }

  if (offset >= fileSizeBytes) {
    if (recordHasContent) {
      recordCount++;
    }
    return { recordCount, estimated: false };
  }

  if (recordCount === 0) {
    return { recordCount: 1, estimated: true };
  }

  const estimatedRecords = Math.max(
    1,
    Math.round((recordCount / offset) * fileSizeBytes),
  );
  return { recordCount: estimatedRecords, estimated: true };
}

function countJsonlRecordsBounded(
  fd: number,
  fileSizeBytes: number,
  byteBudget = LINE_COUNT_BYTE_BUDGET,
): { recordCount: number; estimated: boolean } {
  if (fileSizeBytes === 0) {
    return { recordCount: 0, estimated: false };
  }

  const scanLimit = Math.min(fileSizeBytes, byteBudget);
  const chunkSize = 64 * 1024;
  const buf = Buffer.allocUnsafe(chunkSize);
  let offset = 0;
  let remainder = "";
  let validCount = 0;
  let scannedCompleteBytes = 0;
  let isFirstLine = true;

  const processLine = (rawLine: string) => {
    let line = rawLine;
    if (isFirstLine) {
      isFirstLine = false;
      if (line.startsWith("\uFEFF")) {
        line = line.slice(1);
      }
    }
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      JSON.parse(trimmed);
      validCount++;
    } catch {
      // Skip malformed JSON line so counts match sampler
    }
  };

  while (offset < scanLimit) {
    const toRead = Math.min(chunkSize, scanLimit - offset);
    const bytesRead = fs.readSync(fd, buf, 0, toRead, offset);
    if (bytesRead <= 0) break;

    const text = remainder + buf.subarray(0, bytesRead).toString("utf8");
    const parts = text.split(/\r\n|\n|\r/);
    remainder = parts.pop() ?? "";
    for (const part of parts) {
      processLine(part);
    }
    offset += bytesRead;
    scannedCompleteBytes = offset - Buffer.byteLength(remainder, "utf8");
  }

  if (offset >= fileSizeBytes) {
    if (remainder.length > 0) {
      processLine(remainder);
    }
    return { recordCount: validCount, estimated: false };
  }

  if (validCount === 0 || scannedCompleteBytes <= 0) {
    return { recordCount: validCount, estimated: true };
  }

  const estimatedRecords = Math.max(
    1,
    Math.round((validCount / scannedCompleteBytes) * fileSizeBytes),
  );
  return { recordCount: estimatedRecords, estimated: true };
}

function inspectDelimited(
  fd: number,
  filePath: string,
  fileSizeBytes: number,
  format: "csv" | "tsv",
): TableInspectionResult {
  const bytesToRead = Math.min(fileSizeBytes, SAMPLE_BYTE_BUDGET);
  const buffer = Buffer.allocUnsafe(bytesToRead);
  const bytesRead =
    bytesToRead > 0 ? fs.readSync(fd, buffer, 0, bytesToRead, 0) : 0;
  const chunkTruncated = fileSizeBytes > SAMPLE_BYTE_BUDGET;
  const sampleText = buffer.subarray(0, bytesRead).toString("utf8");

  const delimiter = format === "tsv" ? "\t" : detectDelimiter(sampleText);
  const records = parseDelimitedText(sampleText, delimiter, chunkTruncated);
  const notes: string[] = [];

  if (records.length === 0) {
    return {
      filePath,
      fileName: path.basename(filePath),
      fileSizeBytes,
      format,
      delimiter,
      rowCount: 0,
      rowCountEstimated: false,
      sampledRowCount: 0,
      columnCount: 0,
      columns: [],
      sampleRows: [],
      notes: ["File appears to be empty."],
    };
  }

  const rawHeaders = records[0];
  const headers = rawHeaders.map((h, i) => {
    const trimmed = h.trim();
    return trimmed.length > 0 ? trimmed : `column_${i + 1}`;
  });
  const dataRows = records.slice(1);
  const colValues: string[][] = headers.map(() => []);

  for (const row of dataRows) {
    for (let c = 0; c < headers.length; c++) {
      colValues[c].push(row[c] ?? "");
    }
  }

  const columns = headers.map((name, idx) =>
    inferColumnSchema(name, colValues[idx]),
  );
  const sampleRows = dataRows
    .slice(0, PREVIEW_ROW_LIMIT)
    .map((row) => headers.map((_, idx) => row[idx] ?? ""));

  let rowCount: number;
  let rowCountEstimated = false;

  if (!chunkTruncated) {
    rowCount = dataRows.length;
  } else {
    const recordScan = countDelimitedRecordsBounded(
      fd,
      fileSizeBytes,
      delimiter,
    );
    rowCount = Math.max(0, recordScan.recordCount - 1);
    rowCountEstimated = recordScan.estimated;
    notes.push(
      `Sampled first ${formatBytes(bytesRead)} (${dataRows.length} rows) for schema inference.`,
    );
    if (rowCountEstimated) {
      notes.push(
        `Row count estimated from ${formatBytes(LINE_COUNT_BYTE_BUDGET)} bounded scan.`,
      );
    }
  }

  return {
    filePath,
    fileName: path.basename(filePath),
    fileSizeBytes,
    format,
    delimiter,
    rowCount,
    rowCountEstimated,
    sampledRowCount: dataRows.length,
    columnCount: columns.length,
    columns,
    sampleRows,
    notes,
  };
}

function stringifyJsonCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return String(value);
  }
  return JSON.stringify(value, (_k, v) =>
    typeof v === "bigint" ? v.toString() : v,
  );
}

type JsonParseWithContext = (
  text: string,
  reviver?: (
    key: string,
    value: unknown,
    context?: { source?: string },
  ) => unknown,
) => unknown;

function parseJsonLinePreservingBigInts(line: string): unknown {
  const parseWithContext = JSON.parse as unknown as JsonParseWithContext;
  return parseWithContext(line, (_key, value, context) => {
    if (
      typeof value === "number" &&
      context &&
      typeof context.source === "string" &&
      INT_RE.test(context.source) &&
      !Number.isSafeInteger(value)
    ) {
      return BigInt(context.source);
    }
    return value;
  });
}

function inferJsonlColumnSchema(
  name: string,
  objects: Record<string, unknown>[],
): ColumnSchema {
  let nullCount = 0;
  let nonNullCount = 0;
  let hasMissing = false;
  let hasExplicitNull = false;
  let inferred: InferredType | null = null;
  const distinct = new Set<string>();
  const sampleValues: string[] = [];
  const jsonTypes = new Set<string>();
  let allStringsUuid = true;
  let allStringsEmail = true;
  let allStringsDateTime = true;
  let allStringsDateOnly = true;
  let stringCount = 0;

  for (const obj of objects) {
    if (!Object.prototype.hasOwnProperty.call(obj, name)) {
      hasMissing = true;
      nullCount++;
      continue;
    }

    const val = obj[name];
    if (val === null || val === undefined) {
      hasExplicitNull = true;
      nullCount++;
      continue;
    }

    nonNullCount++;
    const display = stringifyJsonCell(val);
    distinct.add(display);
    if (sampleValues.length < 3 && !sampleValues.includes(display)) {
      sampleValues.push(
        display.length > 48 ? `${display.slice(0, 45)}...` : display,
      );
    }

    let detected: InferredType;
    if (typeof val === "bigint") {
      detected = "int";
      jsonTypes.add("integer");
    } else if (typeof val === "number") {
      if (Number.isInteger(val)) {
        detected = "int";
        jsonTypes.add("integer");
      } else {
        detected = "float";
        jsonTypes.add("number");
      }
    } else if (typeof val === "boolean") {
      detected = "bool";
      jsonTypes.add("boolean");
    } else if (typeof val === "string") {
      jsonTypes.add("string");
      stringCount++;
      const trimmed = val.trim();
      if (!UUID_RE.test(trimmed)) allStringsUuid = false;
      if (!EMAIL_RE.test(trimmed)) allStringsEmail = false;
      if (!ISO_DATETIME_RFC3339_RE.test(trimmed)) allStringsDateTime = false;
      if (!ISO_DATE_ONLY_RE.test(trimmed)) allStringsDateOnly = false;

      if (UUID_RE.test(trimmed)) {
        detected = "uuid";
      } else if (EMAIL_RE.test(trimmed)) {
        detected = "email";
      } else if (ISO_DATE_RE.test(trimmed) || SLASH_DATE_RE.test(trimmed)) {
        detected = "date";
      } else {
        detected = "string";
      }
    } else if (Array.isArray(val)) {
      detected = "string";
      jsonTypes.add("array");
    } else {
      detected = "string";
      jsonTypes.add("object");
    }

    if (inferred === null) {
      inferred = detected;
    } else if (inferred !== detected) {
      if (
        (inferred === "int" && detected === "float") ||
        (inferred === "float" && detected === "int")
      ) {
        inferred = "float";
      } else {
        inferred = "string";
      }
    }
  }

  if (jsonTypes.has("integer") && jsonTypes.has("number")) {
    jsonTypes.delete("integer");
  }
  const orderedJsonTypes = Array.from(jsonTypes);
  let jsonSchemaFormat: string | undefined;
  if (
    orderedJsonTypes.length === 1 &&
    orderedJsonTypes[0] === "string" &&
    stringCount > 0
  ) {
    if (allStringsUuid) jsonSchemaFormat = "uuid";
    else if (allStringsEmail) jsonSchemaFormat = "email";
    else if (allStringsDateTime) jsonSchemaFormat = "date-time";
    else if (allStringsDateOnly) jsonSchemaFormat = "date";
  }

  return {
    name,
    type: inferred ?? "string",
    nullCount,
    nonNullCount,
    distinctCount: distinct.size,
    sampleValues,
    jsonSchemaTypes: orderedJsonTypes,
    jsonSchemaFormat,
    hasMissing,
    hasExplicitNull,
  };
}

function inspectJsonl(
  fd: number,
  filePath: string,
  fileSizeBytes: number,
): TableInspectionResult {
  const bytesToRead = Math.min(fileSizeBytes, SAMPLE_BYTE_BUDGET);
  const buffer = Buffer.allocUnsafe(bytesToRead);
  const bytesRead =
    bytesToRead > 0 ? fs.readSync(fd, buffer, 0, bytesToRead, 0) : 0;
  const chunkTruncated = fileSizeBytes > SAMPLE_BYTE_BUDGET;
  const sampleText = buffer
    .subarray(0, bytesRead)
    .toString("utf8")
    .replace(/^\uFEFF/, "");

  const lines = sampleText.split(/\r\n|\n|\r/);
  if (chunkTruncated && lines.length > 1) {
    lines.pop();
  }

  const objects: Record<string, unknown>[] = [];
  const keyOrder: string[] = [];
  const keySet = new Set<string>();
  let skippedLines = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    try {
      const parsed = parseJsonLinePreservingBigInts(line);
      if (
        parsed !== null &&
        typeof parsed === "object" &&
        !Array.isArray(parsed)
      ) {
        const record = parsed as Record<string, unknown>;
        objects.push(record);
        for (const key of Object.keys(record)) {
          if (!keySet.has(key)) {
            keySet.add(key);
            keyOrder.push(key);
          }
        }
      } else {
        objects.push({ value: parsed });
        if (!keySet.has("value")) {
          keySet.add("value");
          keyOrder.push("value");
        }
      }
    } catch {
      skippedLines++;
    }
  }

  const notes: string[] = [];
  if (skippedLines > 0) {
    notes.push(
      `Skipped ${skippedLines} malformed JSON line(s) in sample chunk.`,
    );
  }

  const columns = keyOrder.map((name) => inferJsonlColumnSchema(name, objects));
  const sampleRows = objects
    .slice(0, PREVIEW_ROW_LIMIT)
    .map((obj) => keyOrder.map((k) => stringifyJsonCell(obj[k])));

  let rowCount: number;
  let rowCountEstimated = false;
  if (!chunkTruncated) {
    rowCount = objects.length;
  } else {
    const recordScan = countJsonlRecordsBounded(fd, fileSizeBytes);
    rowCount = recordScan.recordCount;
    rowCountEstimated = recordScan.estimated;
    notes.push(
      `Sampled first ${formatBytes(bytesRead)} (${objects.length} objects) for schema inference.`,
    );
    if (rowCountEstimated) {
      notes.push(
        `Row count estimated from ${formatBytes(LINE_COUNT_BYTE_BUDGET)} bounded scan.`,
      );
    }
  }

  return {
    filePath,
    fileName: path.basename(filePath),
    fileSizeBytes,
    format: "jsonl",
    rowCount,
    rowCountEstimated,
    sampledRowCount: objects.length,
    columnCount: columns.length,
    columns,
    sampleRows,
    notes,
  };
}

// --- Pure TypeScript Thrift Compact Protocol reader for Parquet FileMetaData ---

class ThriftCompactReader {
  private offset = 0;
  private readonly buf: Buffer;

  constructor(buf: Buffer) {
    this.buf = buf;
  }

  readUByte(): number {
    if (this.offset >= this.buf.length) {
      throw new Error("Unexpected EOF in Thrift footer");
    }
    return this.buf[this.offset++];
  }

  readVarintBigInt(): bigint {
    let result = 0n;
    let shift = 0n;
    while (true) {
      const byte = this.readUByte();
      result |= BigInt(byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) break;
      shift += 7n;
      if (shift > 70n) {
        throw new Error("Varint overflow in Thrift footer");
      }
    }
    return result;
  }

  readVarint32(): number {
    return Number(this.readVarintBigInt());
  }

  readZigZag32(): number {
    const n = this.readVarint32();
    return (n >>> 1) ^ -(n & 1);
  }

  readZigZag64(): number {
    const n = this.readVarintBigInt();
    const decoded = (n >> 1n) ^ -(n & 1n);
    return Number(decoded);
  }

  readString(): string {
    const len = this.readVarint32();
    if (len < 0 || this.offset + len > this.buf.length) {
      throw new Error("Invalid Thrift string length");
    }
    const str = this.buf
      .subarray(this.offset, this.offset + len)
      .toString("utf8");
    this.offset += len;
    return str;
  }

  readListHeader(): { elemType: number; size: number } {
    const sizeAndType = this.readUByte();
    const elemType = sizeAndType & 0x0f;
    let size = (sizeAndType >>> 4) & 0x0f;
    if (size === 15) {
      size = this.readVarint32();
    }
    return { elemType, size };
  }

  readFieldHeader(lastFieldId: number): { fieldType: number; fieldId: number } {
    const byte = this.readUByte();
    if (byte === 0) {
      return { fieldType: 0, fieldId: 0 };
    }
    const delta = (byte >>> 4) & 0x0f;
    const fieldType = byte & 0x0f;
    const fieldId = delta === 0 ? this.readZigZag32() : lastFieldId + delta;
    return { fieldType, fieldId };
  }

  skipField(fieldType: number): void {
    switch (fieldType) {
      case 1: // TRUE
      case 2: // FALSE
        return;
      case 3: // BYTE
        this.offset += 1;
        return;
      case 4: // I16
      case 5: // I32
      case 6: // I64
        this.readVarintBigInt();
        return;
      case 7: // DOUBLE
        this.offset += 8;
        return;
      case 8: {
        // BINARY / STRING
        const len = this.readVarint32();
        this.offset += len;
        return;
      }
      case 9: // LIST
      case 10: {
        // SET
        const { elemType, size } = this.readListHeader();
        for (let i = 0; i < size; i++) {
          this.skipField(elemType);
        }
        return;
      }
      case 11: {
        // MAP
        const size = this.readVarint32();
        if (size > 0) {
          const kvTypes = this.readUByte();
          const keyType = (kvTypes >>> 4) & 0x0f;
          const valType = kvTypes & 0x0f;
          for (let i = 0; i < size; i++) {
            this.skipField(keyType);
            this.skipField(valType);
          }
        }
        return;
      }
      case 12: {
        // STRUCT
        let lastId = 0;
        while (true) {
          const { fieldType: nextType, fieldId } = this.readFieldHeader(lastId);
          if (nextType === 0) break;
          lastId = fieldId;
          this.skipField(nextType);
        }
        return;
      }
      default:
        throw new Error(`Unsupported Thrift compact type ${fieldType}`);
    }
  }
}

interface ParquetSchemaElement {
  name: string;
  physicalType?: number;
  convertedType?: number;
  logicalType?: string;
  numChildren?: number;
  repetitionType?: number;
}

const PARQUET_LOGICAL_TYPE_NAMES: Record<number, string> = {
  1: "STRING",
  2: "MAP",
  3: "LIST",
  4: "ENUM",
  5: "DECIMAL",
  6: "DATE",
  7: "TIME",
  8: "TIMESTAMP",
  10: "INTEGER",
  11: "UNKNOWN",
  12: "JSON",
  13: "BSON",
  14: "UUID",
};

const PARQUET_PHYSICAL_TYPE_NAMES: Record<number, string> = {
  0: "BOOLEAN",
  1: "INT32",
  2: "INT64",
  3: "INT96",
  4: "FLOAT",
  5: "DOUBLE",
  6: "BYTE_ARRAY",
  7: "FIXED_LEN_BYTE_ARRAY",
};

function mapParquetType(el: ParquetSchemaElement): {
  inferred: InferredType;
  rawType: string;
} {
  const physicalName =
    el.physicalType !== undefined
      ? (PARQUET_PHYSICAL_TYPE_NAMES[el.physicalType] ?? "BINARY")
      : "GROUP";

  if (el.logicalType) {
    switch (el.logicalType) {
      case "TIMESTAMP":
      case "DATE":
        return {
          inferred: "date",
          rawType: `${physicalName} (${el.logicalType})`,
        };
      case "UUID":
        return { inferred: "uuid", rawType: `${physicalName} (UUID)` };
      case "DECIMAL":
        return { inferred: "float", rawType: `${physicalName} (DECIMAL)` };
      case "INTEGER":
        return { inferred: "int", rawType: `${physicalName} (INT)` };
      case "STRING":
      case "JSON":
      case "ENUM":
      case "TIME":
        return {
          inferred: "string",
          rawType: `${physicalName} (${el.logicalType})`,
        };
    }
  }

  if (
    el.convertedType === 6 ||
    el.convertedType === 9 ||
    el.convertedType === 10
  ) {
    return { inferred: "date", rawType: `${physicalName} (DATE/TS)` };
  }
  if (
    el.convertedType === 0 ||
    el.convertedType === 21 ||
    el.convertedType === 22
  ) {
    return { inferred: "string", rawType: `${physicalName} (UTF8)` };
  }

  switch (el.physicalType) {
    case 0:
      return { inferred: "bool", rawType: physicalName };
    case 1:
    case 2:
      return { inferred: "int", rawType: physicalName };
    case 3:
      return { inferred: "date", rawType: physicalName };
    case 4:
    case 5:
      return { inferred: "float", rawType: physicalName };
    default:
      return { inferred: "string", rawType: physicalName };
  }
}

function parseParquetLogicalType(
  reader: ThriftCompactReader,
): string | undefined {
  let detected: string | undefined;
  let lastFieldId = 0;

  while (true) {
    const { fieldType, fieldId } = reader.readFieldHeader(lastFieldId);
    if (fieldType === 0) break;
    lastFieldId = fieldId;
    if (detected === undefined && PARQUET_LOGICAL_TYPE_NAMES[fieldId]) {
      detected = PARQUET_LOGICAL_TYPE_NAMES[fieldId];
    }
    reader.skipField(fieldType);
  }

  return detected;
}

function parseParquetSchemaElement(
  reader: ThriftCompactReader,
): ParquetSchemaElement {
  const el: ParquetSchemaElement = { name: "" };
  let lastFieldId = 0;

  while (true) {
    const { fieldType, fieldId } = reader.readFieldHeader(lastFieldId);
    if (fieldType === 0) break;
    lastFieldId = fieldId;

    if (fieldId === 1 && fieldType === 5) {
      el.physicalType = reader.readZigZag32();
    } else if (fieldId === 3 && fieldType === 5) {
      el.repetitionType = reader.readZigZag32();
    } else if (fieldId === 4 && fieldType === 8) {
      el.name = reader.readString();
    } else if (fieldId === 5 && fieldType === 5) {
      el.numChildren = reader.readZigZag32();
    } else if (fieldId === 6 && fieldType === 5) {
      el.convertedType = reader.readZigZag32();
    } else if (fieldId === 10 && fieldType === 12) {
      el.logicalType = parseParquetLogicalType(reader);
    } else {
      reader.skipField(fieldType);
    }
  }

  return el;
}

export function parseParquetFooterMetadata(footerBuf: Buffer): {
  version: number;
  numRows: number;
  rowGroupCount: number;
  createdBy?: string;
  columns: ColumnSchema[];
} {
  const reader = new ThriftCompactReader(footerBuf);
  let version = 1;
  let numRows = 0;
  let rowGroupCount = 0;
  let createdBy: string | undefined;
  const schemaElements: ParquetSchemaElement[] = [];

  let lastFieldId = 0;
  while (true) {
    const { fieldType, fieldId } = reader.readFieldHeader(lastFieldId);
    if (fieldType === 0) break;
    lastFieldId = fieldId;

    if (fieldId === 1 && fieldType === 5) {
      version = reader.readZigZag32();
    } else if (fieldId === 2 && fieldType === 9) {
      const { elemType, size } = reader.readListHeader();
      if (elemType === 12) {
        for (let i = 0; i < size; i++) {
          schemaElements.push(parseParquetSchemaElement(reader));
        }
      } else {
        for (let i = 0; i < size; i++) {
          reader.skipField(elemType);
        }
      }
    } else if (fieldId === 3 && fieldType === 6) {
      numRows = reader.readZigZag64();
    } else if (fieldId === 4 && fieldType === 9) {
      const { elemType, size } = reader.readListHeader();
      rowGroupCount = size;
      for (let i = 0; i < size; i++) {
        reader.skipField(elemType);
      }
    } else if (fieldId === 6 && fieldType === 8) {
      createdBy = reader.readString();
    } else {
      reader.skipField(fieldType);
    }
  }

  const columns: ColumnSchema[] = [];
  const groupStack: { name: string; remaining: number }[] = [];

  for (let idx = 0; idx < schemaElements.length; idx++) {
    const el = schemaElements[idx];
    if (
      idx === 0 &&
      (el.numChildren ?? 0) > 0 &&
      el.physicalType === undefined
    ) {
      continue;
    }

    while (
      groupStack.length > 0 &&
      groupStack[groupStack.length - 1].remaining <= 0
    ) {
      groupStack.pop();
    }

    const parentPrefix = groupStack.map((g) => g.name);
    if (groupStack.length > 0) {
      groupStack[groupStack.length - 1].remaining--;
    }

    const isGroup = el.physicalType === undefined && (el.numChildren ?? 0) > 0;
    if (isGroup) {
      groupStack.push({
        name: el.name || "group",
        remaining: el.numChildren ?? 0,
      });
      continue;
    }

    const fullName =
      parentPrefix.length > 0
        ? `${parentPrefix.join(".")}.${el.name || "unnamed"}`
        : el.name || "unnamed";
    const { inferred, rawType } = mapParquetType(el);
    columns.push({
      name: fullName,
      type: inferred,
      nullCount: 0,
      nonNullCount: el.repetitionType === 0 ? numRows : 0,
      distinctCount: 0,
      sampleValues: [],
      rawType,
    });
  }

  return { version, numRows, rowGroupCount, createdBy, columns };
}

function inspectParquet(
  fd: number,
  filePath: string,
  fileSizeBytes: number,
): TableInspectionResult {
  const fileName = path.basename(filePath);
  const notes: string[] = [];

  if (fileSizeBytes < 12) {
    return {
      filePath,
      fileName,
      fileSizeBytes,
      format: "parquet",
      rowCount: null,
      rowCountEstimated: false,
      sampledRowCount: 0,
      columnCount: 0,
      columns: [],
      sampleRows: [],
      notes: ["File is too small to be a valid Parquet file (< 12 bytes)."],
    };
  }

  const headMagic = Buffer.allocUnsafe(4);
  const tailBuf = Buffer.allocUnsafe(8);
  fs.readSync(fd, headMagic, 0, 4, 0);
  fs.readSync(fd, tailBuf, 0, 8, fileSizeBytes - 8);

  const headOk = headMagic.toString("ascii") === "PAR1";
  const tailOk = tailBuf.subarray(4, 8).toString("ascii") === "PAR1";

  if (!headOk || !tailOk) {
    return {
      filePath,
      fileName,
      fileSizeBytes,
      format: "parquet",
      rowCount: null,
      rowCountEstimated: false,
      sampledRowCount: 0,
      columnCount: 0,
      columns: [],
      sampleRows: [],
      notes: [
        "Missing PAR1 magic header/footer. File may be corrupted or not a Parquet file.",
      ],
    };
  }

  const footerLength = tailBuf.readUInt32LE(0);
  if (
    footerLength === 0 ||
    footerLength > MAX_PARQUET_FOOTER_BYTES ||
    footerLength + 12 > fileSizeBytes
  ) {
    return {
      filePath,
      fileName,
      fileSizeBytes,
      format: "parquet",
      rowCount: null,
      rowCountEstimated: false,
      sampledRowCount: 0,
      columnCount: 0,
      columns: [],
      sampleRows: [],
      notes: [
        `Valid PAR1 header/footer detected, but footer metadata size (${formatBytes(footerLength)}) exceeds safe inline parsing budget.`,
      ],
    };
  }

  try {
    const footerBuf = Buffer.allocUnsafe(footerLength);
    const footerOffset = fileSizeBytes - 8 - footerLength;
    fs.readSync(fd, footerBuf, 0, footerLength, footerOffset);
    const meta = parseParquetFooterMetadata(footerBuf);

    notes.push(
      `Parquet v${meta.version} · ${meta.rowGroupCount} row group(s) · Footer ${formatBytes(footerLength)}`,
    );
    if (meta.createdBy) {
      notes.push(`Created by: ${meta.createdBy}`);
    }
    notes.push(
      "Row data preview requires decoding column pages; open in SheetPeek.app for full table browsing.",
    );

    return {
      filePath,
      fileName,
      fileSizeBytes,
      format: "parquet",
      rowCount: meta.numRows,
      rowCountEstimated: false,
      sampledRowCount: 0,
      columnCount: meta.columns.length,
      columns: meta.columns,
      sampleRows: [],
      notes,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return {
      filePath,
      fileName,
      fileSizeBytes,
      format: "parquet",
      rowCount: null,
      rowCountEstimated: false,
      sampledRowCount: 0,
      columnCount: 0,
      columns: [],
      sampleRows: [],
      notes: [
        `Valid PAR1 Parquet file, but Thrift footer parsing fell back safely (${message}).`,
      ],
    };
  }
}

export function inspectTableFile(filePath: string): TableInspectionResult {
  const format = getFormatFromPath(filePath);
  if (!format) {
    throw new Error(`Unsupported file extension: ${path.extname(filePath)}`);
  }

  const stat = fs.statSync(filePath);
  const fd = fs.openSync(filePath, "r");
  try {
    if (format === "parquet") {
      return inspectParquet(fd, filePath, stat.size);
    }
    if (format === "jsonl") {
      return inspectJsonl(fd, filePath, stat.size);
    }
    return inspectDelimited(fd, filePath, stat.size, format);
  } finally {
    fs.closeSync(fd);
  }
}

function escapeMdCell(value: string, maxLen = 40): string {
  const normalized = value.replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1)}…`;
}

export function formatMarkdownSchema(result: TableInspectionResult): string {
  if (result.columns.length === 0) {
    return "_No columns detected._";
  }

  const lines: string[] = [];
  if (result.format === "parquet") {
    lines.push("| Column | Inferred Type | Physical Type |");
    lines.push("| :--- | :--- | :--- |");
    for (const col of result.columns) {
      lines.push(
        `| \`${escapeMdCell(col.name, 48)}\` | \`${col.type}\` | ${escapeMdCell(col.rawType ?? "-", 32)} |`,
      );
    }
  } else {
    lines.push("| Column | Type | Nulls | Distinct | Samples |");
    lines.push("| :--- | :--- | ---: | ---: | :--- |");
    for (const col of result.columns) {
      const samples =
        col.sampleValues.length > 0
          ? col.sampleValues.map((v) => escapeMdCell(v, 24)).join(", ")
          : "—";
      lines.push(
        `| \`${escapeMdCell(col.name, 40)}\` | \`${col.type}\` | ${col.nullCount} | ${col.distinctCount} | ${samples} |`,
      );
    }
  }

  return lines.join("\n");
}

export function formatMarkdownPreview(
  result: TableInspectionResult,
  maxRows = PREVIEW_ROW_LIMIT,
): string {
  if (result.columns.length === 0 || result.sampleRows.length === 0) {
    return "";
  }

  const maxDisplayCols = 12;
  const displayCols = result.columns.slice(0, maxDisplayCols);
  const rows = result.sampleRows.slice(0, maxRows);

  const headerLine = `| ${displayCols.map((c) => escapeMdCell(c.name, 24)).join(" | ")} |`;
  const sepLine = `| ${displayCols.map(() => "---").join(" | ")} |`;
  const bodyLines = rows.map(
    (row) =>
      `| ${displayCols.map((_, i) => escapeMdCell(row[i] ?? "", 28)).join(" | ")} |`,
  );

  const suffix =
    result.columns.length > maxDisplayCols
      ? `\n\n_Showing first ${maxDisplayCols} of ${result.columns.length} columns._`
      : "";

  return [headerLine, sepLine, ...bodyLines].join("\n") + suffix;
}

const SQL_RESERVED_WORDS = new Set([
  "all",
  "alter",
  "and",
  "any",
  "as",
  "asc",
  "between",
  "by",
  "case",
  "cast",
  "check",
  "column",
  "constraint",
  "create",
  "cross",
  "current_date",
  "current_time",
  "current_timestamp",
  "current_user",
  "default",
  "delete",
  "desc",
  "distinct",
  "drop",
  "else",
  "end",
  "except",
  "exists",
  "false",
  "fetch",
  "for",
  "foreign",
  "from",
  "full",
  "grant",
  "group",
  "having",
  "in",
  "index",
  "inner",
  "insert",
  "intersect",
  "into",
  "is",
  "join",
  "key",
  "left",
  "like",
  "limit",
  "natural",
  "not",
  "null",
  "offset",
  "on",
  "or",
  "order",
  "outer",
  "primary",
  "references",
  "right",
  "row",
  "select",
  "set",
  "table",
  "then",
  "to",
  "true",
  "union",
  "unique",
  "update",
  "user",
  "using",
  "values",
  "when",
  "where",
  "window",
  "with",
]);

function sanitizeSqlIdentifier(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  if (!cleaned) return "col";
  return /^\d/.test(cleaned) ? `c_${cleaned}` : cleaned;
}

function formatSqlIdentifier(ident: string): string {
  return SQL_RESERVED_WORDS.has(ident) ? `"${ident}"` : ident;
}

function mapInferredTypeToSql(type: InferredType): string {
  switch (type) {
    case "int":
      return "BIGINT";
    case "float":
      return "DOUBLE PRECISION";
    case "bool":
      return "BOOLEAN";
    case "date":
      return "TIMESTAMP";
    case "uuid":
      return "UUID";
    case "email":
    case "string":
      return "TEXT";
  }
}

export function generateCreateTableSQL(
  result: TableInspectionResult,
  explicitTableName?: string,
): string {
  const baseName =
    explicitTableName ??
    path.basename(result.fileName, path.extname(result.fileName));
  const tableName = formatSqlIdentifier(sanitizeSqlIdentifier(baseName));

  if (result.columns.length === 0) {
    return `CREATE TABLE ${tableName} ();`;
  }

  const usedIdents = new Set<string>();
  const colDefs = result.columns.map((col) => {
    const base = sanitizeSqlIdentifier(col.name);
    let ident = base;
    let suffix = 2;
    while (usedIdents.has(ident)) {
      ident = `${base}_${suffix}`;
      suffix++;
    }
    usedIdents.add(ident);

    const sqlType = mapInferredTypeToSql(col.type);
    const notNull =
      result.format !== "parquet" && col.nullCount === 0 && col.nonNullCount > 0
        ? " NOT NULL"
        : "";
    return `  ${formatSqlIdentifier(ident)} ${sqlType}${notNull}`;
  });

  return `CREATE TABLE ${tableName} (\n${colDefs.join(",\n")}\n);`;
}

export function generateJsonSchema(result: TableInspectionResult): string {
  const properties: Record<string, Record<string, unknown>> = {};
  const required: string[] = [];

  for (const col of result.columns) {
    const prop: Record<string, unknown> = {};

    if (col.jsonSchemaTypes !== undefined) {
      const types = [...col.jsonSchemaTypes];
      if (col.hasExplicitNull && !types.includes("null")) {
        types.push("null");
      }
      if (types.length === 0) {
        prop.type = col.hasExplicitNull ? "null" : "string";
      } else if (types.length === 1) {
        prop.type = types[0];
      } else {
        prop.type = types;
      }
      if (col.jsonSchemaFormat) {
        prop.format = col.jsonSchemaFormat;
      }
      if (!col.hasMissing && (col.nonNullCount > 0 || col.hasExplicitNull)) {
        required.push(col.name);
      }
    } else {
      let baseType: string;
      switch (col.type) {
        case "int":
          baseType = "integer";
          break;
        case "float":
          baseType = "number";
          break;
        case "bool":
          baseType = "boolean";
          break;
        case "date":
          baseType = "string";
          prop.format = "date-time";
          break;
        case "uuid":
          baseType = "string";
          prop.format = "uuid";
          break;
        case "email":
          baseType = "string";
          prop.format = "email";
          break;
        case "string":
          baseType = "string";
          break;
      }

      if (result.format !== "parquet" && col.nullCount > 0) {
        prop.type = [baseType, "null"];
      } else {
        prop.type = baseType;
      }

      if (
        result.format !== "parquet" &&
        col.nullCount === 0 &&
        col.nonNullCount > 0
      ) {
        required.push(col.name);
      }
    }

    properties[col.name] = prop;
  }

  const schema: Record<string, unknown> = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: path.basename(result.fileName, path.extname(result.fileName)),
    type: "object",
    properties,
  };
  if (required.length > 0) {
    schema.required = required;
  }

  return JSON.stringify(schema, null, 2);
}

export function discoverLocalTabularFiles(
  extraDirectory?: string,
  maxFiles = 50,
): DiscoveredFile[] {
  const home = os.homedir();
  const dirs = [
    path.join(home, "Downloads"),
    path.join(home, "Desktop"),
    path.join(home, "Documents"),
  ];

  if (extraDirectory && extraDirectory.trim().length > 0) {
    const resolved = extraDirectory.startsWith("~")
      ? path.join(home, extraDirectory.slice(1))
      : path.resolve(extraDirectory);
    if (!dirs.includes(resolved)) {
      dirs.unshift(resolved);
    }
  }

  const seenPaths = new Set<string>();
  const discovered: DiscoveredFile[] = [];

  for (const dir of dirs) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (entry.name.startsWith(".")) continue;
      const fullPath = path.join(dir, entry.name);
      if (seenPaths.has(fullPath)) continue;

      const format = getFormatFromPath(fullPath);
      if (!format) continue;

      try {
        const stat = fs.statSync(fullPath);
        seenPaths.add(fullPath);
        discovered.push({
          filePath: fullPath,
          fileName: entry.name,
          directory: dir,
          sizeBytes: stat.size,
          mtimeMs: stat.mtimeMs,
          format,
          source: "recent",
        });
      } catch {
        continue;
      }
    }
  }

  discovered.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return discovered.slice(0, maxFiles);
}
