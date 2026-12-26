import { MAX_RANDOM_STRING_LENGTH, parseCount } from "../params";
import { CommandDefinition } from "../types";
import {
  CHAR_TABLES,
  FAKE_LOCALES,
  STANDARD_SEQUENCES,
  generateFakeNames,
  generateGuids,
  generateRandomCharWords,
  generateRandomFromList,
  generateRandomIps,
  getDayNames,
  getHexCharTable,
  getMonthNames,
  insertFact,
  insertLineNumbers,
  repeatSequence,
  spreadPaste,
} from "../transforms/generateCore";

function parseLengthRange(raw: string | undefined): { min: number; max: number } {
  const text = (raw?.trim() || "8").trim();
  const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(text);
  let min: number;
  let max: number;
  if (rangeMatch) {
    min = Number(rangeMatch[1]);
    max = Number(rangeMatch[2]);
  } else if (/^\d+$/.test(text)) {
    min = Number(text);
    max = min;
  } else {
    throw new Error("Length must be a positive integer or range like 4-12.");
  }
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 1) {
    throw new Error("Length must be a positive integer or range like 4-12.");
  }
  if (max < min) {
    throw new Error("Maximum length cannot be lower than minimum length.");
  }
  if (max > MAX_RANDOM_STRING_LENGTH) {
    throw new Error(`Length cannot exceed ${MAX_RANDOM_STRING_LENGTH}.`);
  }
  return { min, max };
}

export const generateFakeDataCommand: CommandDefinition = {
  id: "textPowerTools.generateFakeData",
  title: "Generate Fake Names",
  category: "GenerateFakeData",
  kind: "generate",
  keywords: ["faker", "fake", "name", "person"],
  parameters: [
    {
      name: "dataType",
      label: "Data Type",
      type: "select",
      defaultValue: "fullName",
      requireInlineSelection: true,
      options: [
        { title: "Full Names", value: "fullName" },
        { title: "First Names", value: "firstName" },
        { title: "Last Names", value: "lastName" },
      ],
    },
    { name: "locale", label: "Locale", type: "select", defaultValue: "en", options: FAKE_LOCALES },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
  ],
  execute: (ctx) => ({
    output: generateFakeNames(
      (ctx.params.dataType as "firstName" | "lastName" | "fullName") || "fullName",
      ctx.params.locale || "en",
      parseCount(ctx.params.count),
    ),
  }),
};

export const generateRandomFromListCommand: CommandDefinition = {
  id: "textPowerTools.generateRandomFromList",
  title: "Generate Random from List",
  category: "GenerateFakeData",
  kind: "generate",
  keywords: ["random", "choice", "pick", "list"],
  parameters: [
    {
      name: "items",
      label: "Comma-separated Items",
      type: "text",
      placeholder: "foo, bar, baz",
      required: true,
      historyKey: "history.generateItems-fromRandomUserInput",
    },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
  ],
  execute: (ctx) => ({
    output: generateRandomFromList(ctx.params.items ?? "", parseCount(ctx.params.count)),
  }),
};

export const generateRandomStringCommand: CommandDefinition = {
  id: "textPowerTools.generateRandomString",
  title: "Generate Random String",
  category: "GenerateFakeData",
  kind: "generate",
  keywords: ["random", "word", "string", "password", "token", "hex", "ascii"],
  parameters: [
    {
      name: "charset",
      label: "Character Set",
      type: "select",
      defaultValue: "alphanumeric",
      requireInlineSelection: true,
      options: [
        { title: "Alphanumeric (a-z A-Z 0-9)", value: "alphanumeric" },
        { title: "Lowercase letters", value: "lowercase" },
        { title: "Uppercase letters", value: "uppercase" },
        { title: "All letters", value: "letters" },
        { title: "ASCII printable", value: "ascii" },
        { title: "Decimal digits", value: "decimal" },
        { title: "Hex characters", value: "hex" },
      ],
    },
    { name: "length", label: "Length (e.g. 8 or 4-12)", type: "text", defaultValue: "8", required: false },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
  ],
  execute: (ctx) => {
    const { min, max } = parseLengthRange(ctx.params.length);
    const charset = ctx.params.charset || "alphanumeric";
    const table =
      charset === "hex"
        ? getHexCharTable(ctx.settings)
        : (CHAR_TABLES[charset as keyof typeof CHAR_TABLES] ?? CHAR_TABLES.alphanumeric);
    return { output: generateRandomCharWords(table, min, max, parseCount(ctx.params.count)) };
  },
};

export const generateGuidsCommand: CommandDefinition = {
  id: "textPowerTools.generateGuids",
  title: "Generate GUIDs / UUIDs",
  category: "GenerateFakeData",
  kind: "generate",
  keywords: ["uuid", "guid", "id", "v4"],
  parameters: [
    {
      name: "format",
      label: "Format",
      type: "select",
      defaultValue: "withDash",
      options: [
        { title: "With dash", value: "withDash" },
        { title: "No dash", value: "noDash" },
      ],
    },
    { name: "count", label: "Count", type: "number", defaultValue: "1", required: false },
  ],
  execute: (ctx) => ({
    output: generateGuids(ctx.params.format === "noDash" ? "noDash" : "withDash", parseCount(ctx.params.count, 1)),
  }),
};

export const generateRandomIpsCommand: CommandDefinition = {
  id: "textPowerTools.generateRandomIps",
  title: "Generate Random IP Addresses",
  category: "GenerateFakeData",
  kind: "generate",
  keywords: ["ip", "ipv4", "ipv6", "network"],
  parameters: [
    {
      name: "type",
      label: "IP Version",
      type: "select",
      defaultValue: "ipv4",
      requireInlineSelection: true,
      options: [
        { title: "IPv4", value: "ipv4" },
        { title: "IPv6", value: "ipv6" },
      ],
    },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
  ],
  execute: (ctx) => ({
    output: generateRandomIps(ctx.params.type === "ipv6" ? "ipv6" : "ipv4", parseCount(ctx.params.count)),
  }),
};

export const insertDateTimeCommand: CommandDefinition = {
  id: "textPowerTools.insertDateTime",
  title: "Insert Date / Time",
  category: "InsertFacts",
  kind: "generate",
  keywords: ["date", "time", "timestamp", "utc", "unix", "iso"],
  parameters: [
    {
      name: "kind",
      label: "Format",
      type: "select",
      defaultValue: "utcTimestamp",
      requireInlineSelection: true,
      options: [
        { title: "UTC ISO timestamp", value: "utcTimestamp" },
        { title: "Unix timestamp (seconds)", value: "unixTimestamp" },
        { title: "Date (en-US)", value: "date" },
        { title: "Local date", value: "localDate" },
        { title: "Time (en-US)", value: "time" },
        { title: "Local time", value: "localTime" },
        { title: "Timestamp (en-US)", value: "timestamp" },
        { title: "Local timestamp", value: "localTimestamp" },
      ],
    },
  ],
  execute: (ctx) => ({
    output: insertFact(
      (ctx.params.kind as
        | "date"
        | "localDate"
        | "time"
        | "localTime"
        | "timestamp"
        | "localTimestamp"
        | "utcTimestamp"
        | "unixTimestamp") || "utcTimestamp",
      ctx.settings,
    ),
  }),
};

export const insertLineNumbersCommand: CommandDefinition = {
  id: "textPowerTools.insertLineNumbers",
  title: "Insert Line Numbers",
  category: "InsertLineNumbers",
  kind: "transform",
  keywords: ["line", "numbers", "pad", "prefix"],
  parameters: [
    {
      name: "style",
      label: "Style",
      type: "select",
      defaultValue: "plain",
      options: [
        { title: "Plain (1, 2, 3...)", value: "plain" },
        { title: "Zero-padded (01, 02, ...)", value: "padded" },
      ],
    },
  ],
  execute: (ctx) => ({ output: insertLineNumbers(ctx.input, ctx.params.style === "padded") }),
};

export const insertSequenceCommand: CommandDefinition = {
  id: "textPowerTools.insertSequence",
  title: "Insert Predefined Sequence",
  category: "InsertSeries",
  kind: "generate",
  keywords: ["sequence", "letters", "greek", "nato", "months", "days"],
  parameters: [
    {
      name: "sequence",
      label: "Sequence",
      type: "select",
      defaultValue: "lowercaseLetters",
      requireInlineSelection: true,
      options: [
        { title: "Lowercase letters (a–z)", value: "lowercaseLetters" },
        { title: "Uppercase letters (A–Z)", value: "uppercaseLetters" },
        { title: "Lowercase Greek (α–ω)", value: "lowercaseGreek" },
        { title: "Uppercase Greek (Α–Ω)", value: "uppercaseGreek" },
        { title: "NATO phonetic alphabet", value: "natoPhonetic" },
        { title: "English month names (long)", value: "monthsLongEn" },
        { title: "English month names (short)", value: "monthsShortEn" },
        { title: "Locale month names (long)", value: "monthsLongLocal" },
        { title: "Locale month names (short)", value: "monthsShortLocal" },
        { title: "English day names (long)", value: "daysLongEn" },
        { title: "English day names (short)", value: "daysShortEn" },
        { title: "Locale day names (long)", value: "daysLongLocal" },
        { title: "Locale day names (short)", value: "daysShortLocal" },
      ],
    },
    { name: "count", label: "Count (blank = full)", type: "number", defaultValue: "", required: false },
  ],
  execute: (ctx) => {
    const seq = ctx.params.sequence || "lowercaseLetters";
    const localLocale = ctx.settings.customLocale || undefined;
    let items: readonly string[];
    if (seq === "monthsLongEn") items = getMonthNames("en-US", "long");
    else if (seq === "monthsShortEn") items = getMonthNames("en-US", "short");
    else if (seq === "monthsLongLocal") items = getMonthNames(localLocale, "long");
    else if (seq === "monthsShortLocal") items = getMonthNames(localLocale, "short");
    else if (seq === "daysLongEn") items = getDayNames("en-US", "long");
    else if (seq === "daysShortEn") items = getDayNames("en-US", "short");
    else if (seq === "daysLongLocal") items = getDayNames(localLocale, "long");
    else if (seq === "daysShortLocal") items = getDayNames(localLocale, "short");
    else items = STANDARD_SEQUENCES[seq as keyof typeof STANDARD_SEQUENCES] ?? STANDARD_SEQUENCES.lowercaseLetters;
    const count = parseCount(ctx.params.count, items.length);
    return { output: repeatSequence(items, count) };
  },
};

export const spreadPasteCommand: CommandDefinition = {
  id: "textPowerTools.spreadPaste",
  title: "Spread Paste from Clipboard",
  category: "Paste",
  kind: "transform",
  keywords: ["spread", "paste", "clipboard", "lines"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "once",
      options: [
        { title: "Once", value: "once" },
        { title: "Repeat", value: "repeat" },
      ],
    },
    {
      name: "emptyLines",
      label: "Empty Lines",
      type: "select",
      defaultValue: "include",
      options: [
        { title: "Include empty lines", value: "include" },
        { title: "Skip empty lines", value: "skip" },
      ],
    },
  ],
  execute: (ctx) => ({
    output: spreadPaste(ctx.input, ctx.clipboard, {
      repeat: ctx.params.mode === "repeat",
      skipEmpty: ctx.params.emptyLines === "skip",
    }),
  }),
};

export const GENERATE_COMMANDS: CommandDefinition[] = [
  generateFakeDataCommand,
  generateRandomFromListCommand,
  generateRandomStringCommand,
  generateGuidsCommand,
  generateRandomIpsCommand,
  insertDateTimeCommand,
  insertLineNumbersCommand,
  insertSequenceCommand,
  spreadPasteCommand,
];
