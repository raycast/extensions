import { type BatchFormat } from "./batch-settings";

export const SPREADSHEET_CSV_WARNING =
  "Spreadsheet-safe CSV is a transformed copy. A leading single quote is added when a value starts with =, +, -, @, tab, or carriage return, or when it contains a control character. Those cells are not the generated passwords. This does not make the file safe in every spreadsheet.";

export const NUMBERING_NOTE = "Numbering is presentation metadata and is not part of the generated password.";

export const DELIMITER_WARNING =
  "A generated password contains this delimiter, so the text can be read in more than one way.";

export const JSON_NUMBERING_NOTE = "Numbering is not included in JSON. The array contains the exact passwords.";

export type BulkFormatRequest = {
  format: BatchFormat;
  delimiter: string;
  numbering: boolean;
};

export type BulkFormatResult = {
  text: string;
  warnings: string[];
};

function csvField(value: string): string {
  if (/[",\r\n]/u.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function needsSpreadsheetGuard(value: string): boolean {
  if (value.startsWith("=") || value.startsWith("+") || value.startsWith("-") || value.startsWith("@")) {
    return true;
  }
  if (value.startsWith("\t") || value.startsWith("\r")) {
    return true;
  }
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function spreadsheetField(value: string): string {
  return csvField(needsSpreadsheetGuard(value) ? `'${value}` : value);
}

function plainDelimiter(format: BatchFormat, delimiter: string): string | null {
  if (format === "newline") {
    return "\n";
  }
  if (format === "comma") {
    return ",";
  }
  if (format === "space") {
    return " ";
  }
  if (format === "custom") {
    return delimiter;
  }
  return null;
}

export function formatBulkOutput(passwords: readonly string[], request: BulkFormatRequest): BulkFormatResult {
  const values = passwords.slice();
  const warnings: string[] = [];
  if (request.format === "json") {
    if (request.numbering) {
      warnings.push(JSON_NUMBERING_NOTE);
    }
    return { text: JSON.stringify(values), warnings };
  }
  if (request.format === "csv" || request.format === "csv-safe") {
    const field = request.format === "csv-safe" ? spreadsheetField : csvField;
    if (request.format === "csv-safe") {
      warnings.push(SPREADSHEET_CSV_WARNING);
    }
    if (request.numbering) {
      warnings.push(NUMBERING_NOTE);
    }
    const lines = values.map((password, index) =>
      request.numbering ? `${index + 1},${field(password)}` : field(password),
    );
    return { text: lines.join("\n"), warnings };
  }
  const delimiter = plainDelimiter(request.format, request.delimiter);
  if (!delimiter || Array.from(delimiter).length === 0 || Array.from(delimiter).length > 16) {
    return { text: "", warnings: ["Enter a delimiter of 1 to 16 characters."] };
  }
  if (values.some((password) => password.includes(delimiter))) {
    warnings.push(DELIMITER_WARNING);
  }
  const rendered = request.numbering ? values.map((password, index) => `${index + 1}. ${password}`) : values;
  if (request.numbering) {
    warnings.push(NUMBERING_NOTE);
  }
  return { text: rendered.join(delimiter), warnings };
}
