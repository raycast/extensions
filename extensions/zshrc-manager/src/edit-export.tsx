import EditItemForm, { type EditItemConfig } from "./lib/edit-item-form";
import { parseExports } from "./utils/parsers";
import { escapeRegExp } from "./utils/shell-escape";

interface EditExportProps {
  /** Existing variable name (for editing) */
  existingVariable?: string;
  /** Existing variable value (for editing) */
  existingValue?: string;
  /** Section where this export belongs */
  sectionLabel?: string;
  /** 0-based instance of the section label for duplicate labels */
  sectionOccurrence?: number | undefined;
  /** Exact 1-based physical line number of the export in the file */
  lineNumber?: number | undefined;
  /** SHA-256 content revision when the export was loaded */
  fileRevision?: string | undefined;
  /** Callback when export is saved */
  onSave?: () => void;
}

/**
 * Configuration for editing exports
 */
export const exportConfig: EditItemConfig = {
  keyLabel: "Variable Name",
  valueLabel: "Value",
  keyPlaceholder: "e.g., PATH, EDITOR, NODE_ENV",
  valuePlaceholder: "e.g., /usr/local/bin, vim, production",
  keyPattern: /^[A-Z_][A-Z0-9_]*$/,
  keyValidationError: "Variable name must be uppercase and contain only letters, numbers, and underscores",
  generateLine: (variable, value) => `export ${variable}=${value}`,
  // Match export lines with quoted or unquoted values and optional inline
  // comments. The name is regex-escaped, and whitespace is horizontal-only:
  // `\s` would cross the newline and swallow the next line when the value is
  // empty.
  // Groups: (1) leading whitespace, (2) value, (3) inline comment.
  // Quote- and substitution-aware rewrite guard: allows double quotes (with
  // nested `$(...)`), single quotes, ANSI-C `$'...'`, backslash escapes,
  // command substitutions `$(...)` (with inner quoted strings tokenized so
  // `'('` cannot swallow a sibling variable) / `` `...` ``, arithmetic
  // `$((...))`, parameter expansions `${...}`, and an optional trailing
  // whitespace-separated `# comment` (group 3), while refusing unquoted
  // whitespace (`export FOO=1 BAR=2`) and unquoted command separators
  // (`;`, `&`, `|`, covering `export A=1;B=2`, `export A=1&&B=2`, `;;`,
  // `; fi`). Disjoint first-character alternatives keep matching linear-time.
  generatePattern: (variable) =>
    new RegExp(
      `^([ \\t]*)(?:export|typeset[ \\t]+-x)[ \\t]+${escapeRegExp(variable)}[ \\t]*=((?:"(?:[^"\\\\#$]|\\\\.|\\$\\((?:\\\\[^#\\n]|'[^'#\\n]*'|"(?:[^"\\\\#\\n]|\\\\.)*"|[^"'()#\\\\]|\\((?:\\\\[^#\\n]|'[^'#\\n]*'|"(?:[^"\\\\#\\n]|\\\\.)*"|[^"'()#\\\\])*\\))*\\)|\\$(?!\\())*"|\\$'(?:[^'\\\\#]|\\\\.)*'|\\$\\((?:\\\\[^#\\n]|'[^'#\\n]*'|"(?:[^"\\\\#\\n]|\\\\.)*"|[^"'()#\\\\]|\\((?:\\\\[^#\\n]|'[^'#\\n]*'|"(?:[^"\\\\#\\n]|\\\\.)*"|[^"'()#\\\\])*\\))*\\)|\\$\\{(?:[^{}#]|\\{[^{}#]*\\})*\\}|'[^'#]*'|\`[^\`#\\n]*\`|\\\\[^#\\n]|\\$(?![('({])|[^"'#;&|\\\\$\\s\`])*)(?:([ \\t]+#.*)|[ \\t]*)$`,
      "gm",
    ),
  generateReplacement: (variable, value) => `export ${variable}=${value}`,
  // Match every definition the display parser renders so `replaceFirstScoped`
  // sees all visible duplicates (including `;;` or `#` lines) and fails closed
  // as ambiguous/unsupported rather than silently rewriting a sibling definition.
  matchesDisplayLine: (line, variable) => parseExports(line).some((exp) => exp.variable === variable),
  itemType: "export",
  itemTypeCapitalized: "Export",
};

/**
 * Form component for creating or editing exports
 */
export default function EditExport({
  existingVariable,
  existingValue,
  sectionLabel,
  sectionOccurrence,
  lineNumber,
  fileRevision,
  onSave,
}: EditExportProps) {
  return (
    <EditItemForm
      existingKey={existingVariable}
      existingValue={existingValue}
      sectionLabel={sectionLabel}
      sectionOccurrence={sectionOccurrence}
      lineNumber={lineNumber}
      fileRevision={fileRevision}
      onSave={onSave}
      config={exportConfig}
    />
  );
}
