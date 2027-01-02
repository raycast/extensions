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
  // Quote-aware rewrite guard: allow `;;` inside quoted values (e.g.
  // `export MESSAGE="first;;second"`), unquoted backslash escapes (`it\'s`),
  // and ANSI-C strings (`$'it\'s'`), while refusing `#`, unquoted case
  // terminators (`;;`, `;&`, `;|`), and inline block closers (`; fi`, `; esac`)
  // so rewriting or deleting cannot corrupt shell syntax.
  generatePattern: (variable) =>
    new RegExp(
      `^([ \\t]*)(?:export|typeset[ \\t]+-x)[ \\t]+${escapeRegExp(variable)}[ \\t]*=[ \\t]*((?:"(?:[^"\\\\#]|\\\\.)*"|\\$'(?:[^'\\\\#]|\\\\.)*'|'[^'#]*'|\\\\[^#\\n]|\\$(?!')|[^"'#;\\\\$\\n]|;(?!;|\\&|\\||[ \\t]*(?:fi|esac)(?:[ \\t;]|$)))*?)[ \\t]*$`,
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
  onSave,
}: EditExportProps) {
  return (
    <EditItemForm
      existingKey={existingVariable}
      existingValue={existingValue}
      sectionLabel={sectionLabel}
      sectionOccurrence={sectionOccurrence}
      onSave={onSave}
      config={exportConfig}
    />
  );
}
