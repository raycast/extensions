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

// Quote- and substitution-aware single-assignment export value fragments
// (disjoint first-character alternatives guarantee linear-time matching):
const CMD_SUB_ATOM = `(?:\\\\[^#\\n]|\\$'(?:[^'\\\\#\\n]|\\\\.)*'|'[^'#\\n]*'|"(?:[^"\\\\#\\n]|\\\\.)*"|\\$(?!')|[^"'()#\\\\$\\n])`;
const CMD_SUB_EXPR = `\\$\\((?:${CMD_SUB_ATOM}|\\(${CMD_SUB_ATOM}*\\))*\\)`;
const PARAM_ATOM = `(?:\\\\[^#\\n]|\\$'(?:[^'\\\\#\\n]|\\\\.)*'|'[^'#\\n]*'|"(?:[^"\\\\#\\n]|\\\\.)*"|\\$(?!['{])|[^{}"'#\\\\$\\n])`;
const PARAM_EXPR = `\\$\\{(?:${PARAM_ATOM}|\\$\\{(?:${PARAM_ATOM}|\\$\\{${PARAM_ATOM}*\\})*\\})*\\}`;
const DOUBLE_QUOTED_EXPR = `"(?:[^"\\\\#$]|\\\\.|${CMD_SUB_EXPR}|\\$(?!\\())*"`;
const EXPORT_VALUE_EXPR = `(?:${DOUBLE_QUOTED_EXPR}|\\$'(?:[^'\\\\#]|\\\\.)*'|${CMD_SUB_EXPR}|${PARAM_EXPR}|'[^'#]*'|\`(?:\\\\[^#\\n]|[^\`#\\\\\\n])*\`|\\\\[^#\\n]|\\$(?![('({])|[^"'#;&|<>()\\\\$\\s\`])*`;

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
  // Match single-assignment export lines with quoted or unquoted values.
  // The name is regex-escaped, and whitespace is horizontal-only: `\s` would
  // cross the newline and swallow the next line when the value is empty.
  // Refuses unquoted whitespace (`export FOO=1 BAR=2`), unquoted `#`, unquoted
  // redirections (`<`, `>`), and unquoted command separators (`;`, `&`, `|`,
  // covering `export PROMPT_MARK="\#"; source ~/.local.zsh`, `;;`, `; fi`,
  // `; esac`) so editing or deleting one export can never delete chained
  // commands, redirections, or sibling assignments.
  generatePattern: (variable) =>
    new RegExp(
      `^([ \\t]*)(?:export|typeset[ \\t]+-x)[ \\t]+${escapeRegExp(variable)}[ \\t]*=(${EXPORT_VALUE_EXPR})[ \\t]*$`,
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
