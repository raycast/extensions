import { MAX_RANDOM_STRING_LENGTH, parseCount, parseIntParam } from "../../params";
import {
  CHAR_TABLES,
  generatePasswordWords,
  generateRandomCharWords,
  getHexCharTable,
} from "../../transforms/generate/randomString";
import { CommandDefinition } from "../../types";

export const generateRandomStringCommand: CommandDefinition = {
  id: "textPowerTools.generateRandomString",
  cliName: "cmd-generate-random-string",
  title: "Random String",
  category: "Generate",
  kind: "generate",
  customView: "optionList",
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
        { title: "Password (mixed lower/upper/digit/symbol)", value: "password" },
        { title: "Lowercase letters", value: "lowercase" },
        { title: "Uppercase letters", value: "uppercase" },
        { title: "All letters (alpha)", value: "letters" },
        { title: "ASCII printable (any)", value: "ascii" },
        { title: "Decimal digits", value: "decimal" },
        { title: "Hex characters", value: "hex" },
      ],
    },
    { name: "minLength", label: "Min Length", type: "number", defaultValue: "16", required: false },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
    {
      name: "maxLength",
      label: "Max Length (optional)",
      type: "number",
      defaultValue: "",
      required: false,
      inline: false,
    },
    { name: "exclude", type: "text", label: "Exclude Characters", placeholder: "0O1l", inline: false },
    {
      name: "customAlphabet",
      type: "text",
      label: "Custom Alphabet (optional)",
      defaultValue: "",
      placeholder: "e.g. ABC123!@#",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => {
    const minLength = parseIntParam(ctx.params.minLength, 16, "Min length");
    const rawMax = ctx.params.maxLength?.trim() ?? "";
    const maxLength = rawMax === "" ? minLength : parseIntParam(rawMax, minLength, "Max length");
    if (minLength < 1 || maxLength < 1) {
      throw new Error("Minimum and maximum length must be positive integers.");
    }
    if (maxLength < minLength) {
      throw new Error("Maximum length cannot be lower than minimum length.");
    }
    if (maxLength > MAX_RANDOM_STRING_LENGTH) {
      throw new Error(`Length cannot exceed ${MAX_RANDOM_STRING_LENGTH}.`);
    }
    const customAlphabet = ctx.params.customAlphabet ?? "";
    const charset = ctx.params.charset || "alphanumeric";
    const excluded = new Set(Array.from(ctx.params.exclude ?? ""));
    const count = parseCount(ctx.params.count, 5);
    if (customAlphabet.length === 0 && charset === "password") {
      return { output: generatePasswordWords(minLength, maxLength, count, excluded) };
    }
    const baseTable =
      customAlphabet.length > 0
        ? customAlphabet
        : charset === "hex"
          ? getHexCharTable(ctx.settings)
          : (CHAR_TABLES[charset as keyof typeof CHAR_TABLES] ?? CHAR_TABLES.alphanumeric);
    const allowed = Array.from(new Set(Array.from(baseTable)))
      .filter((ch) => !excluded.has(ch))
      .join("");
    if (!allowed) throw new Error("Exclusions remove every available character.");
    return { output: generateRandomCharWords(allowed, minLength, maxLength, count) };
  },
};
