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
  description?: string;
  options?: ParameterOption[];
  historyKey?: string;
}

export interface ExecutionResult {
  output: string;
  clipboardText?: string;
  message?: string;
  openInDetail?: boolean;
  warning?: string;
}

export type CommandKind = "transform" | "generate" | "clearHistory" | "setSlot" | "pasteSlot";

export interface CommandContext {
  input: string;
  clipboard: string;
  params: Record<string, string>;
  settings: TransformSettings;
}

export interface CommandDefinition {
  id: string;
  title: string;
  category: CommandCategoryId;
  kind: CommandKind;
  keywords?: string[];
  parameters?: CommandParameterDef[];
  historyKey?: string;
  note?: string;
  execute: (ctx: CommandContext) => ExecutionResult;
}

export function splitLines(text: string): string[] {
  if (text.length === 0) {
    return [];
  }
  return text.split(/\r?\n/);
}

export function splitLinesPreserveEmpty(text: string): string[] {
  return text.split(/\r?\n/);
}

export function joinLines(lines: string[]): string {
  return lines.join("\n");
}
