import { CommandDefinition } from "../types";
import { CaseTransformType, changeCaseLines, transformTextLines } from "../transforms/caseAndText";

export const separateWordsCommand: CommandDefinition = {
  id: "textPowerTools.separateWords",
  title: "Separate Words",
  category: "SeparateWords",
  kind: "transform",
  keywords: ["split", "words", "space", "slash", "backslash", "path"],
  parameters: [
    {
      name: "separator",
      label: "Separator",
      type: "select",
      defaultValue: "space",
      requireInlineSelection: true,
      options: [
        { title: "Spaces", value: "space" },
        { title: "Forward slashes (/)", value: "forwardSlash" },
        { title: "Backslashes (\\)", value: "backslash" },
      ],
    },
  ],
  execute: (ctx) => {
    const sep = ctx.params.separator || "space";
    const type: CaseTransformType =
      sep === "forwardSlash"
        ? "separateWithForwardSlashes"
        : sep === "backslash"
          ? "separateWithBackslashes"
          : "separateWithSpaces";
    return { output: changeCaseLines(ctx.input, type) };
  },
};

export const changeCaseCommand: CommandDefinition = {
  id: "textPowerTools.changeCase",
  title: "Change Case",
  category: "ChangeLetters",
  kind: "transform",
  keywords: [
    "case",
    "camel",
    "pascal",
    "snake",
    "kebab",
    "dash",
    "constant",
    "dot",
    "title",
    "sentence",
    "sponge",
    "swap",
  ],
  parameters: [
    {
      name: "caseType",
      label: "Target Case",
      type: "select",
      defaultValue: "camelCase",
      requireInlineSelection: true,
      options: [
        { title: "camelCase", value: "camelCase" },
        { title: "PascalCase", value: "pascalCase" },
        { title: "snake_case", value: "snakeCase" },
        { title: "dash-case (kebab-case)", value: "dashCase" },
        { title: "CONSTANT_CASE", value: "constantCase" },
        { title: "dot.case", value: "dotCase" },
        { title: "Title Case", value: "titleCase" },
        { title: "Sentence case", value: "sentenceCase" },
        { title: "SpOnGe cAsE", value: "spongeCase" },
        { title: "sWAP cASE", value: "swapCase" },
      ],
    },
  ],
  execute: (ctx) => ({
    output: changeCaseLines(ctx.input, (ctx.params.caseType as CaseTransformType) || "camelCase"),
  }),
};

export const unicodeNormalizeCommand: CommandDefinition = {
  id: "textPowerTools.unicodeNormalize",
  title: "Unicode Normalize",
  category: "ChangeLetters",
  kind: "transform",
  keywords: ["unicode", "normalize", "nfc", "nfd", "nfkc", "nfkd"],
  parameters: [
    {
      name: "form",
      label: "Form",
      type: "select",
      defaultValue: "nfc",
      requireInlineSelection: true,
      options: [
        { title: "NFC", value: "nfc" },
        { title: "NFD", value: "nfd" },
        { title: "NFKC", value: "nfkc" },
        { title: "NFKD", value: "nfkd" },
      ],
    },
  ],
  execute: (ctx) => ({
    output: transformTextLines(ctx.input, (ctx.params.form as "nfc" | "nfd" | "nfkc" | "nfkd") || "nfc"),
  }),
};

export const reverseTextCommand: CommandDefinition = {
  id: "textPowerTools.reverseText",
  title: "Reverse Text",
  category: "ChangeLetters",
  kind: "transform",
  keywords: ["reverse", "flip", "backwards"],
  execute: (ctx) => ({ output: transformTextLines(ctx.input, "reverse") }),
};

export const latinizeCommand: CommandDefinition = {
  id: "textPowerTools.latinize",
  title: "Latinize (Remove Diacritics)",
  category: "ChangeLetters",
  kind: "transform",
  keywords: ["latinize", "ascii", "accents", "diacritics"],
  execute: (ctx) => ({ output: transformTextLines(ctx.input, "latinize") }),
};

export const slugifyCommand: CommandDefinition = {
  id: "textPowerTools.slugify",
  title: "Slugify",
  category: "ChangeLetters",
  kind: "transform",
  keywords: ["slug", "url", "kebab"],
  execute: (ctx) => ({ output: transformTextLines(ctx.input, "slugify") }),
};

export const CASE_COMMANDS: CommandDefinition[] = [
  separateWordsCommand,
  changeCaseCommand,
  unicodeNormalizeCommand,
  reverseTextCommand,
  latinizeCommand,
  slugifyCommand,
];
