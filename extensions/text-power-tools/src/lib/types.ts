export type CommandCategoryId =
  | "FilterLines"
  | "ExtractInfo"
  | "Pad"
  | "SeparateWords"
  | "Trim"
  | "FormatContentAsTable"
  | "ChangeLetters"
  | "Join"
  | "Sort"
  | "GenerateFakeData"
  | "InsertFacts"
  | "InsertNumbers"
  | "InsertLineNumbers"
  | "InsertSeries"
  | "Paste"
  | "TextSlot"
  | "Converter"
  | "IncreaseDecrease"
  | "Encoder"
  | "Selection"
  | "Remove";

export const CATEGORY_LABELS: Record<CommandCategoryId, string> = {
  FilterLines: "Filter Lines",
  ExtractInfo: "Extract Info & Count",
  Pad: "Pad & Affix",
  SeparateWords: "Separate Words",
  Trim: "Trim",
  FormatContentAsTable: "Format as Table",
  ChangeLetters: "Change Case & Transform",
  Join: "Join & Split Lines",
  Sort: "Sort Lines",
  GenerateFakeData: "Generate Fake Data",
  InsertFacts: "Insert Dates & Times",
  InsertNumbers: "Insert Number Sequences",
  InsertLineNumbers: "Insert Line Numbers",
  InsertSeries: "Insert Predefined Sequences",
  Paste: "Spread Paste",
  TextSlot: "Text Slots (1–5)",
  Converter: "Convert & Format Numbers",
  IncreaseDecrease: "Increase / Decrease Numbers",
  Encoder: "Encode & Decode",
  Selection: "Repeat & Selection",
  Remove: "Remove & Clean",
};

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
  type: "text" | "number" | "select";
  placeholder?: string;
  defaultValue?: string;
  required?: boolean;
  requireInlineSelection?: boolean;
  options?: ParameterOption[];
  historyKey?: string;
}

export interface ExecutionResult {
  output: string;
  clipboardText?: string;
  copyOnly?: boolean;
  message?: string;
  warning?: string;
  sideEffectOnly?: boolean;
}

export interface CommandContext {
  input: string;
  clipboard: string;
  params: Record<string, string>;
  settings: TransformSettings;
}

interface BaseCommandDefinition {
  id: string;
  title: string;
  category: CommandCategoryId;
  keywords?: string[];
  parameters?: CommandParameterDef[];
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
