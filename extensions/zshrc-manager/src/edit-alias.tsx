import EditItemForm, { type EditItemConfig } from "./lib/edit-item-form";
import { parseAliases } from "./utils/parsers";
import { escapeRegExp, shellQuote } from "./utils/shell-escape";

interface EditAliasProps {
  /** Existing alias name (for editing) */
  existingName?: string;
  /** Existing alias command (for editing) */
  existingCommand?: string;
  /** Section where this alias belongs */
  sectionLabel?: string;
  /** 0-based instance of the section label for duplicate labels */
  sectionOccurrence?: number | undefined;
  /** Exact 1-based physical line number of the alias in the file */
  lineNumber?: number | undefined;
  /** SHA-256 content revision when the alias was loaded */
  fileRevision?: string | undefined;
  /** Callback when alias is saved */
  onSave?: () => void;
}

/**
 * Configuration for editing aliases
 */
export const aliasConfig: EditItemConfig = {
  keyLabel: "Alias Name",
  valueLabel: "Command",
  keyPlaceholder: "e.g., ll, gs, dev",
  valuePlaceholder: "e.g., ls -la, git status, npm run dev",
  keyPattern: /^[a-zA-Z_][a-zA-Z0-9_]*$/,
  keyValidationError:
    "Alias name must start with letter or underscore and contain only letters, numbers, and underscores",
  generateLine: (name, command) => {
    if (command.includes("\n") || command.includes("\r")) {
      throw new Error("Alias commands cannot contain line breaks");
    }
    return `alias ${name}=${shellQuote(command)}`;
  },
  // Quote-aware alias rewrite pattern: matches single-quoted (including
  // `'\''` and `'"'"'` escapes) and double-quoted aliases with no `#` inside
  // the value, plus an optional trailing whitespace-separated `# comment`.
  // Refuses `#` inside quoted values so `replaceFirstScoped` fails closed as
  // unsupported instead of corrupting the command or falling back to a sibling.
  // Groups: (1) leading whitespace, (2) value, (3) inline comment.
  generatePattern: (name) =>
    new RegExp(
      `^([ \\t]*)alias[ \\t]+${escapeRegExp(name)}[ \\t]*=((?:'[^'#\\n]*'(?:(?:\\\\'|"'")'[^'#\\n]*')*|"(?:[^"\\\\#\\n]|\\\\[^#\\n])*"))(?:([ \\t]+#.*)|[ \\t]*)$`,
      "gm",
    ),
  generateReplacement: (name, command) => {
    if (command.includes("\n") || command.includes("\r")) {
      throw new Error("Alias commands cannot contain line breaks");
    }
    return `alias ${name}=${shellQuote(command)}`;
  },
  // Match every definition the display parser renders so `replaceFirstScoped`
  // sees all visible definitions in the section (including commands containing
  // `#`) and fails closed as unsupported/ambiguous rather than falling through
  // to a sibling definition in another section.
  matchesDisplayLine: (line, name) => parseAliases(line).some((alias) => alias.name === name),
  itemType: "alias",
  itemTypeCapitalized: "Alias",
};

/**
 * Form component for creating or editing aliases
 */
export default function EditAlias({
  existingName,
  existingCommand,
  sectionLabel,
  sectionOccurrence,
  lineNumber,
  fileRevision,
  onSave,
}: EditAliasProps) {
  return (
    <EditItemForm
      existingKey={existingName}
      existingValue={existingCommand}
      sectionLabel={sectionLabel}
      sectionOccurrence={sectionOccurrence}
      lineNumber={lineNumber}
      fileRevision={fileRevision}
      onSave={onSave}
      config={aliasConfig}
    />
  );
}
