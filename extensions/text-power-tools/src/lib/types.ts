export type CommandCategoryId =
  | "Count"
  | "Sort"
  | "ChangeCase"
  | "PrettifyMinify"
  | "Sanitize"
  | "Extract"
  | "Filter"
  | "Convert"
  | "Format"
  | "JoinSplit"
  | "EncodeDecode"
  | "Generate"
  | "TextSlots";

export const CATEGORY_LABELS: Record<CommandCategoryId, string> = {
  Count: "Count & Deduplicate",
  Sort: "Sort",
  ChangeCase: "Change Case & Text",
  PrettifyMinify: "Prettify & Minify",
  Sanitize: "Trim, Tidy & Sanitize",
  Extract: "Extract",
  Filter: "Filter",
  Convert: "Convert",
  Format: "Format",
  JoinSplit: "Join & Split",
  EncodeDecode: "Encode, Decode & Hash",
  Generate: "Generate & Insert",
  TextSlots: "Text Slots & Paste",
};

export interface BrowserSpec {
  name: string;
  title: string;
  subtitle: string;
  description: string;
  icon: string;
  categories: CommandCategoryId[];
}

export const BROWSER_SPECS: BrowserSpec[] = [
  {
    name: "count-dedupe",
    title: "Count & Deduplicate",
    subtitle: "Text Power Tools",
    description:
      "Count lines, words, characters, occurrences, remove/isolate duplicates, and inspect Unicode or invisible characters.",
    icon: "icons/count-occurrences.png",
    categories: ["Count"],
  },
  {
    name: "sort-lines",
    title: "Sort Lines",
    subtitle: "Text Power Tools",
    description:
      "Sort lines case-sensitively, naturally, by column, length, word/grapheme count, semver, IP address, number, shuffle, or reverse.",
    icon: "icons/sort-lines.png",
    categories: ["Sort"],
  },
  {
    name: "change-case",
    title: "Change Case & Text",
    subtitle: "Text Power Tools",
    description:
      "13 case styles, selective case-to-case converter, slugify, separate words, reverse text, and repeat text.",
    icon: "icons/case-pascal.png",
    categories: ["ChangeCase"],
  },
  {
    name: "prettify-minify",
    title: "Prettify & Minify",
    subtitle: "Text Power Tools",
    description: "Format or minify JSON, SQL, JavaScript, HTML, CSS, and XML.",
    icon: "icons/prettify-minify.png",
    categories: ["PrettifyMinify"],
  },
  {
    name: "trim-sanitize",
    title: "Trim, Tidy & Sanitize",
    subtitle: "Text Power Tools",
    description:
      "Trim lines, clean whitespace/empty lines, sanitize HTML/ANSI/control/non-ASCII/diacritics, Unicode normalize, truncate, redact/obfuscate, and find & replace.",
    icon: "icons/trim-lines.png",
    categories: ["Sanitize"],
  },
  {
    name: "extract",
    title: "Extract",
    subtitle: "Text Power Tools",
    description:
      "Extract patterns with regex, test patterns live in the interactive Regex Tester, and extract URLs, emails, IPs, numbers, dates, paths, mentions, and hashtags.",
    icon: "icons/extract-info.png",
    categories: ["Extract"],
  },
  {
    name: "filter-lines",
    title: "Filter Lines",
    subtitle: "Text Power Tools",
    description: "Include or exclude lines by string or regex (replace, copy, or cut) and clear filter history.",
    icon: "icons/filter-include.png",
    categories: ["Filter"],
  },
  {
    name: "convert",
    title: "Convert",
    subtitle: "Text Power Tools",
    description:
      "Convert number bases, adjust/round numbers, scientific notation, dates, relative time, humanize (bytes/duration/cron/numbers), colors, indentation, EOL, encodings, JSON power tools, and Markdown tools.",
    icon: "icons/convert-color.png",
    categories: ["Convert"],
  },
  {
    name: "format",
    title: "Format",
    subtitle: "Text Power Tools",
    description:
      "Commaize numbers, format tables (CSV/TSV/Markdown), toggle quotes & brackets, pad/equalize lines, affix/wrap, align to separator, and convert lines to code lists or SQL IN.",
    icon: "icons/format-table.png",
    categories: ["Format"],
  },
  {
    name: "join-split",
    title: "Join & Split Lines",
    subtitle: "Text Power Tools",
    description:
      "Split lines by separator, every Nth line, or max length; join lines with separator, every Nth line, or min length.",
    icon: "icons/split-lines.png",
    categories: ["JoinSplit"],
  },
  {
    name: "encode-decode",
    title: "Encode, Decode & Hash",
    subtitle: "Text Power Tools",
    description:
      "Base64, URL/form-urlencoded, URL & Query Dissector, HTML/XML entities, JWT, JSON ↔ YAML, JSON escape, quote escapes, Unicode escapes, and cryptographic hashes.",
    icon: "icons/url-encode.png",
    categories: ["EncodeDecode"],
  },
  {
    name: "generate",
    title: "Generate & Insert",
    subtitle:
      "Generate fake data, UUIDs, passwords, random values, Lorem Ipsum, coordinates, dates, and number or word sequences.",
    description:
      "Generate fake data, UUIDs, passwords, random values, Lorem Ipsum, coordinates, dates, and number or word sequences.",
    icon: "icons/fake-names.png",
    categories: ["Generate"],
  },
  {
    name: "text-slots",
    title: "Text Slots & Paste",
    subtitle: "Text Power Tools",
    description: "Manage, preview, store, and paste persistent text slots (1–5) and spread-paste clipboard lines.",
    icon: "icons/text-slots.png",
    categories: ["TextSlots"],
  },
];

export interface TransformSettings {
  caseSensitiveFiltering: boolean;
  insertUppercaseHexNumbers: boolean;
  defaultPadString: string;
  customLocale: string;
  loremIpsumMinWordsPerSentence: number;
  loremIpsumMaxWordsPerSentence: number;
  loremIpsumMinSentencesPerParagraph: number;
  loremIpsumMaxSentencesPerParagraph: number;
}

export const DEFAULT_SETTINGS: TransformSettings = {
  caseSensitiveFiltering: true,
  insertUppercaseHexNumbers: false,
  defaultPadString: " ",
  customLocale: "",
  loremIpsumMinWordsPerSentence: 4,
  loremIpsumMaxWordsPerSentence: 16,
  loremIpsumMinSentencesPerParagraph: 4,
  loremIpsumMaxSentencesPerParagraph: 8,
};

export interface ParameterOption {
  title: string;
  value: string;
}

export interface CommandParameterDef {
  name: string;
  label: string;
  type: "text" | "number" | "float" | "select";
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
  requireInlineSelection?: boolean;
  inline?: boolean;
  options?: ParameterOption[];
  historyKey?: string;
  /** Whether this parameter is persisted as a sticky last-used value (defaults to true). */
  persist?: boolean;
  /** Render text parameters as a multi-line text area. */
  multiline?: boolean;
  /**
   * Direct command invocation without an inline value opens the parameter form instead of running with the default.
   * Unlike `required`, this does not make the Raycast argument mandatory.
   */
  requireExplicitValue?: boolean;
}

export interface DuplicateKeyOccurrence {
  key: string;
  occurrences: Array<{ line: number; column: number }>;
}

export interface ExecutionResult {
  output: string;
  clipboardText?: string;
  copyOnly?: boolean;
  message?: string;
  warning?: string;
  /** Optional preview/detail report (e.g. Unicode normalization changes before applying). */
  report?: string;
  sideEffectOnly?: boolean;
  requiresManualConfirmation?: boolean;
  confirmationReason?: string;
  duplicateKeys?: DuplicateKeyOccurrence[];
  approximateDiff?: boolean;
  /** In-memory provenance. Only a successful explicit delivery can commit it. */
  history?: {
    input?: string;
    params?: Record<string, string>;
    stepIds?: string[];
    isPipeline?: boolean;
  };
}

export interface CommandContext {
  input: string;
  clipboard: string;
  params: Record<string, string>;
  settings: TransformSettings;
}

interface BaseCommandDefinition {
  /** Direct invocation uses defaults without opening a form. */
  instant?: boolean;
  id: string;
  cliName?: string;
  title: string;
  category: CommandCategoryId;
  keywords?: string[];
  parameters?: CommandParameterDef[];
  customView?: "convertCase" | "optionList" | "textSlots" | "regexTester";
  /**
   * Line-oriented transforms get their input normalised before execution: CRLF is converted to LF and a single
   * trailing newline is removed, then both are restored on the output. Defaults to a per-category value.
   */
  lineBased?: boolean;
}

export type CommandDefinition =
  | (BaseCommandDefinition & {
      kind: "transform" | "generate";
      execute: (ctx: CommandContext) => ExecutionResult;
    })
  | (BaseCommandDefinition & {
      kind: "clearHistory";
      historyKeys: string[];
    })
  | (BaseCommandDefinition & {
      kind: "setSlot" | "pasteSlot";
    });

export function splitLinesPreserveEmpty(text: string): string[] {
  return text.split(/\r?\n/);
}

export function joinLines(lines: string[]): string {
  return lines.join("\n");
}
