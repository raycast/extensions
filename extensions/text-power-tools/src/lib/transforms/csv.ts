export interface CsvRow {
  fields: string[];
  raw: string;
}

export function parseCsvRows(input: string): CsvRow[] {
  const records: CsvRow[] = [];
  let start = 0;
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldStarted = false;
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      i += 1;
      continue;
    }

    if (ch === ",") {
      row.push(field);
      field = "";
      fieldStarted = false;
      i += 1;
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      row.push(field);
      records.push({ fields: row, raw: input.slice(start, i) });
      row = [];
      field = "";
      fieldStarted = false;
      if (ch === "\r" && i + 1 < len && input[i + 1] === "\n") {
        i += 2;
      } else {
        i += 1;
      }
      start = i;
      continue;
    }

    field += ch;
    fieldStarted = true;
    i += 1;
  }

  if (inQuotes) {
    throw new Error("Invalid CSV: unclosed quoted field.");
  }

  if (fieldStarted || row.length > 0) {
    row.push(field);
    records.push({ fields: row, raw: input.slice(start, i) });
  }

  return records;
}

export function columnValues(rows: CsvRow[], column: number): string[] {
  if (column < 1) throw new Error("Column must be a positive integer.");
  return rows.map(({ fields }, index) => {
    if (column > fields.length) throw new Error("Missing column " + column + " in record " + (index + 1));
    return fields[column - 1];
  });
}

export type CsvColumnOperation = "selectReorder" | "remove" | "rename" | "fillDown" | "fillEmpty" | "audit";

export interface TransformCsvOptions {
  groupColumn?: string;
  fillText?: string;
}

export interface TableAuditIssue {
  kind: "raggedRow" | "emptyColumn" | "inconsistentType" | "leadingZeroId";
  message: string;
  rowNumbers?: number[];
  columnIndex?: number;
  columnName?: string;
}

export interface TableAuditResult {
  rowCount: number;
  dataRowCount: number;
  columnCount: number;
  issues: TableAuditIssue[];
  output: string;
  message: string;
}

export function serializeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeCsvRows(rows: string[][], lineEnding: "\n" | "\r\n" = "\n"): string {
  return rows.map((row) => row.map(serializeCsvField).join(",")).join(lineEnding);
}

function resolveColumnIndex(header: string[], rawSpec: string): number {
  const spec = rawSpec.trim();
  if (!spec) {
    throw new Error("Column specification cannot be empty.");
  }
  if (/^\d+$/.test(spec)) {
    const number = Number(spec);
    if (number < 1 || number > header.length) {
      throw new Error("Unknown CSV column: " + spec);
    }
    return number - 1;
  }
  const index = header.indexOf(spec);
  if (index === -1) {
    throw new Error("Unknown CSV column: " + spec);
  }
  if (header.lastIndexOf(spec) !== index) {
    throw new Error("Duplicate column name. Use a column number.");
  }
  return index;
}

function parseColumnSpecList(raw: string): string[] {
  if (!raw.trim()) {
    throw new Error("Column specification cannot be empty.");
  }
  const parsed = parseCsvRows(raw);
  const fields = parsed[0]?.fields.map((f) => f.trim()) ?? [];
  if (fields.length === 0 || fields.some((f) => f === "")) {
    throw new Error("Column specification cannot contain empty entries.");
  }
  return fields;
}

function classifyAuditCellType(value: string): "number" | "boolean" | "date" | "string" {
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "true" || lower === "false") {
    return "boolean";
  }
  if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    return "number";
  }
  if (/^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(trimmed)) {
    return "date";
  }
  return "string";
}

function isLeadingZeroId(value: string): boolean {
  const trimmed = value.trim();
  return /^0\d+$/.test(trimmed);
}

export function auditTable(input: string, options: { hasHeader?: boolean } = {}): TableAuditResult {
  if (input.trim() === "") {
    return {
      rowCount: 0,
      dataRowCount: 0,
      columnCount: 0,
      issues: [],
      output: "Empty table — nothing to audit.",
      message: "Empty table",
    };
  }

  const rows = parseCsvRows(input);
  if (rows.length === 0) {
    return {
      rowCount: 0,
      dataRowCount: 0,
      columnCount: 0,
      issues: [],
      output: "Empty table — nothing to audit.",
      message: "Empty table",
    };
  }

  const hasHeader = options.hasHeader !== false;
  const header = hasHeader ? rows[0].fields : rows[0].fields.map((_, idx) => `column_${idx + 1}`);
  const dataStartIndex = hasHeader ? 1 : 0;
  const expectedCols = header.length;
  const issues: TableAuditIssue[] = [];

  // 1. Ragged rows (1-based row numbers where row 1 is header when hasHeader=true)
  for (let r = dataStartIndex; r < rows.length; r++) {
    const fields = rows[r].fields;
    if (fields.length === 1 && fields[0].trim() === "" && expectedCols > 1) {
      continue;
    }
    if (fields.length !== expectedCols) {
      issues.push({
        kind: "raggedRow",
        message: `Row ${r + 1}: expected ${expectedCols} column${expectedCols === 1 ? "" : "s"}, found ${fields.length}.`,
        rowNumbers: [r + 1],
      });
    }
  }

  // 2. Per-column analysis: empty columns, inconsistent types, leading-zero IDs
  const maxCols = Math.max(expectedCols, ...rows.map((r) => r.fields.length));
  for (let c = 0; c < maxCols; c++) {
    const colName = c < header.length && header[c].trim() !== "" ? header[c].trim() : `column_${c + 1}`;
    let nonEmptyCount = 0;
    const typeRows = new Map<string, number[]>();
    const leadingZeroEntries: Array<{ row: number; value: string }> = [];

    for (let r = dataStartIndex; r < rows.length; r++) {
      const fields = rows[r].fields;
      if (fields.length === 1 && fields[0].trim() === "" && expectedCols > 1) {
        continue;
      }
      const raw = c < fields.length ? fields[c] : "";
      const trimmed = raw.trim();
      if (trimmed === "") {
        continue;
      }
      nonEmptyCount += 1;
      const cellType = classifyAuditCellType(trimmed);
      const list = typeRows.get(cellType) ?? [];
      list.push(r + 1);
      typeRows.set(cellType, list);
      if (isLeadingZeroId(trimmed)) {
        leadingZeroEntries.push({ row: r + 1, value: trimmed });
      }
    }

    if (nonEmptyCount === 0 && rows.length > dataStartIndex) {
      issues.push({
        kind: "emptyColumn",
        message: `Column ${c + 1} (${colName}): completely empty across all data rows.`,
        columnIndex: c + 1,
        columnName: colName,
      });
      continue;
    }

    if (typeRows.size > 1) {
      const breakdown = Array.from(typeRows.entries())
        .map(([t, rList]) => `${t} (rows ${rList.slice(0, 5).join(", ")}${rList.length > 5 ? ", …" : ""})`)
        .join("; ");
      const allRows = Array.from(typeRows.values()).flat();
      issues.push({
        kind: "inconsistentType",
        message: `Column ${c + 1} (${colName}): inconsistent types — ${breakdown}.`,
        rowNumbers: allRows,
        columnIndex: c + 1,
        columnName: colName,
      });
    }

    if (leadingZeroEntries.length > 0) {
      const sample = leadingZeroEntries
        .slice(0, 5)
        .map((e) => `${e.value} (row ${e.row})`)
        .join(", ");
      const extra = leadingZeroEntries.length > 5 ? ` (+${leadingZeroEntries.length - 5} more)` : "";
      issues.push({
        kind: "leadingZeroId",
        message: `Column ${c + 1} (${colName}): leading-zero ID(s) at risk of numeric coercion — ${sample}${extra}.`,
        rowNumbers: leadingZeroEntries.map((e) => e.row),
        columnIndex: c + 1,
        columnName: colName,
      });
    }
  }

  const dataRowCount = rows.length - dataStartIndex;
  const headerSummary = `Table Audit: ${rows.length} row${rows.length === 1 ? "" : "s"} (${dataRowCount} data), ${expectedCols} column${expectedCols === 1 ? "" : "s"}`;
  const lines = [headerSummary];
  if (issues.length === 0) {
    lines.push("No issues found.");
  } else {
    lines.push(`Issues (${issues.length}):`);
    for (const issue of issues) {
      lines.push(`- ${issue.message}`);
    }
  }

  return {
    rowCount: rows.length,
    dataRowCount,
    columnCount: expectedCols,
    issues,
    output: lines.join("\n"),
    message:
      issues.length === 0
        ? "No issues found"
        : `Found ${issues.length} issue${issues.length === 1 ? "" : "s"} across ${dataRowCount} data row${dataRowCount === 1 ? "" : "s"}`,
  };
}

export function transformCsvColumns(
  input: string,
  operation: CsvColumnOperation,
  spec: string,
  options: TransformCsvOptions = {},
): string {
  if (operation === "audit") {
    return auditTable(input).output;
  }

  const rows = parseCsvRows(input);
  if (rows.length === 0) {
    return "";
  }
  const header = rows[0].fields;

  if (operation === "fillEmpty") {
    const fillValue = options.fillText ?? "";
    const targetIndices = spec.trim()
      ? parseColumnSpecList(spec).map((t) => resolveColumnIndex(header, t))
      : header.map((_, idx) => idx);
    const outputRows: string[][] = [header];
    for (let r = 1; r < rows.length; r++) {
      const fields = [...rows[r].fields];
      const isEmptyRow = fields.every((f) => f.trim() === "");
      if (isEmptyRow && fields.length === 1 && header.length > 1) {
        outputRows.push(fields);
        continue;
      }
      for (const colIndex of targetIndices) {
        if (colIndex < fields.length && fields[colIndex].trim() === "") {
          fields[colIndex] = fillValue;
        }
      }
      outputRows.push(fields);
    }
    return serializeCsvRows(outputRows);
  }

  if (operation === "fillDown") {
    const targets = parseColumnSpecList(spec);
    const targetIndices = targets.map((t) => resolveColumnIndex(header, t));
    const groupColIndex = options.groupColumn?.trim() ? resolveColumnIndex(header, options.groupColumn) : undefined;
    const lastValues = new Map<number, string>();
    let lastGroupValue: string | undefined;

    const outputRows: string[][] = [header];
    for (let r = 1; r < rows.length; r++) {
      const fields = [...rows[r].fields];
      const isEmptyRow = fields.every((f) => f.trim() === "");
      if (isEmptyRow) {
        lastValues.clear();
        lastGroupValue = undefined;
        outputRows.push(fields);
        continue;
      }

      if (groupColIndex !== undefined) {
        const groupVal = fields[groupColIndex] ?? "";
        if (groupVal.trim() !== "") {
          if (lastGroupValue !== undefined && groupVal !== lastGroupValue) {
            lastValues.clear();
          }
          lastGroupValue = groupVal;
        }
      }

      for (const colIndex of targetIndices) {
        if (colIndex >= fields.length) {
          continue;
        }
        const current = fields[colIndex];
        if (current.trim() === "") {
          const carried = lastValues.get(colIndex);
          if (carried !== undefined) {
            fields[colIndex] = carried;
          }
        } else {
          lastValues.set(colIndex, current);
        }
      }

      outputRows.push(fields);
    }
    return serializeCsvRows(outputRows);
  }

  if (operation === "selectReorder") {
    const targets = parseColumnSpecList(spec);
    const indices = targets.map((t) => resolveColumnIndex(header, t));
    const result = rows.map(({ fields }, rowIndex) =>
      indices.map((colIndex) => {
        if (colIndex >= fields.length) {
          throw new Error("Missing column " + (colIndex + 1) + " in record " + (rowIndex + 1));
        }
        return fields[colIndex];
      }),
    );
    return serializeCsvRows(result);
  }

  if (operation === "remove") {
    const targets = parseColumnSpecList(spec);
    const removeSet = new Set(targets.map((t) => resolveColumnIndex(header, t)));
    if (removeSet.size >= header.length) {
      throw new Error("Cannot remove all CSV columns.");
    }
    const result = rows.map(({ fields }) => fields.filter((_, index) => !removeSet.has(index)));
    return serializeCsvRows(result);
  }

  // rename
  const mappings = parseColumnSpecList(spec);
  const nextHeader = [...header];
  for (const mapping of mappings) {
    const eqIndex = mapping.indexOf("=");
    const sepIndex = eqIndex !== -1 ? eqIndex : mapping.indexOf(":");
    if (sepIndex === -1) {
      throw new Error(`Invalid rename mapping "${mapping}". Use old=new.`);
    }
    const oldSpec = mapping.slice(0, sepIndex).trim();
    const newName = mapping.slice(sepIndex + 1).trim();
    if (!newName) {
      throw new Error(`New column name cannot be empty in "${mapping}".`);
    }
    const colIndex = resolveColumnIndex(header, oldSpec);
    nextHeader[colIndex] = newName;
  }
  return serializeCsvRows([nextHeader, ...rows.slice(1).map((row) => row.fields)]);
}

export function sortCsv(input: string, by: string, ascending: boolean, sensitive: boolean, locale?: string) {
  const rows = parseCsvRows(input);
  const header = rows.shift();
  if (!header) return "";
  const number = /^\d+$/.test(by) ? Number(by) : header.fields.indexOf(by) + 1;
  if (!number || number > header.fields.length) throw new Error("Unknown CSV column: " + by);
  if (!/^\d+$/.test(by) && header.fields.lastIndexOf(by) !== number - 1)
    throw new Error("Duplicate column name. Use a column number.");
  columnValues(rows, number);
  const collator = new Intl.Collator(locale, { sensitivity: sensitive ? "variant" : "base", numeric: true });
  rows.sort((a, b) => collator.compare(a.fields[number - 1], b.fields[number - 1]) * (ascending ? 1 : -1));
  return [header, ...rows].map((row) => row.raw).join("\n");
}
