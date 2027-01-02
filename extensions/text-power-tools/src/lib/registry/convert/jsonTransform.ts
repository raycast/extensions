import { JsonTransformMode, MissingBehavior, transformJsonTools } from "../../transforms/jsonTools";
import { CommandDefinition } from "../../types";

const JSON_TRANSFORM_MODES: readonly JsonTransformMode[] = [
  "flatten",
  "unflatten",
  "jsonToCsv",
  "csvToJson",
  "jsonToTypeScript",
  "extractPath",
  "arrayToJsonl",
  "jsonlToArray",
  "renameKeys",
  "explodeArray",
  "extractKeys",
];

function parseJsonTransformMode(raw: string | undefined): JsonTransformMode {
  if (raw && (JSON_TRANSFORM_MODES as readonly string[]).includes(raw)) {
    return raw as JsonTransformMode;
  }
  return "flatten";
}

function parseMissingBehavior(raw: string | undefined): MissingBehavior {
  return raw === "strict" ? "strict" : "skip";
}

function parseJsonlErrorMode(raw: string | undefined): "stop" | "skip" {
  return raw === "skip" ? "skip" : "stop";
}

function parseRenameTargetCase(raw: string | undefined): "camelCase" | "snake_case" | "kebab-case" | "PascalCase" {
  if (raw === "snake_case" || raw === "kebab-case" || raw === "PascalCase") {
    return raw;
  }
  return "camelCase";
}

function parseEmptyArrayPolicy(raw: string | undefined): "skip" | "keepNull" | "keepEmpty" {
  if (raw === "keepNull" || raw === "keepEmpty") {
    return raw;
  }
  return "skip";
}

function parseExplodeOutputFormat(raw: string | undefined): "json" | "jsonl" | "csv" {
  if (raw === "jsonl" || raw === "csv") {
    return raw;
  }
  return "json";
}

export const jsonTransformCommand: CommandDefinition = {
  id: "textPowerTools.jsonTransform",
  cliName: "cmd-json-transform",
  title: "JSON Power Tools",
  category: "Convert",
  kind: "transform",
  lineBased: false,
  customView: "optionList",
  keywords: [
    "json",
    "jsonl",
    "ndjson",
    "path",
    "jsonpath",
    "extract",
    "flatten",
    "unflatten",
    "rename",
    "explode",
    "csv",
    "typescript",
    "interface",
    "schema",
    "convert",
    "table",
  ],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "flatten",
      options: [
        { title: "Flatten (Dot-Notation)", value: "flatten" },
        { title: "Unflatten (Nested JSON)", value: "unflatten" },
        { title: "JSON → CSV", value: "jsonToCsv" },
        { title: "CSV → JSON", value: "csvToJson" },
        { title: "JSON → TypeScript Interface", value: "jsonToTypeScript" },
        { title: "Extract by Path (JSON Path)", value: "extractPath" },
        { title: "JSON Array → JSONL", value: "arrayToJsonl" },
        { title: "JSONL → JSON Array", value: "jsonlToArray" },
        { title: "Rename Keys (Case / Rules)", value: "renameKeys" },
        { title: "Explode Nested Array", value: "explodeArray" },
        { title: "Extract All Flattened Keys", value: "extractKeys" },
      ],
    },
    {
      name: "path",
      label: "JSON Path (Extract / Explode Array)",
      type: "text",
      placeholder: "e.g. users[*].id or items",
      required: false,
      inline: false,
    },
    {
      name: "missingBehavior",
      label: "Missing Values",
      type: "select",
      defaultValue: "skip",
      inline: false,
      options: [
        { title: "Skip missing (warn count)", value: "skip" },
        { title: "Strict (throw error)", value: "strict" },
      ],
    },
    {
      name: "onError",
      label: "JSONL Error Policy",
      type: "select",
      defaultValue: "stop",
      inline: false,
      options: [
        { title: "Stop on invalid line", value: "stop" },
        { title: "Skip invalid lines (warn)", value: "skip" },
      ],
    },
    {
      name: "targetCase",
      label: "Rename Key Case",
      type: "select",
      defaultValue: "camelCase",
      inline: false,
      options: [
        { title: "camelCase", value: "camelCase" },
        { title: "snake_case", value: "snake_case" },
        { title: "kebab-case", value: "kebab-case" },
        { title: "PascalCase", value: "PascalCase" },
      ],
    },
    {
      name: "maxDepth",
      label: "Rename Max Depth",
      type: "number",
      placeholder: "Unlimited",
      required: false,
      inline: false,
    },
    {
      name: "renameRules",
      label: "Rename Pattern Rules (optional)",
      type: "text",
      multiline: true,
      placeholder: "**.user_id -> **.userID\narticles.createdAt -> articles.creation_time",
      required: false,
      inline: false,
    },
    {
      name: "keySeparator",
      label: "Key Separator (Extract Keys)",
      type: "text",
      placeholder: "Newline (default)",
      required: false,
      inline: false,
    },
    {
      name: "emptyArrayPolicy",
      label: "Empty Array Policy (Explode)",
      type: "select",
      defaultValue: "skip",
      inline: false,
      options: [
        { title: "Skip row", value: "skip" },
        { title: "Keep row with null", value: "keepNull" },
        { title: "Keep row with empty array", value: "keepEmpty" },
      ],
    },
    {
      name: "outputFormat",
      label: "Output Format (Explode)",
      type: "select",
      defaultValue: "json",
      inline: false,
      options: [
        { title: "JSON Array", value: "json" },
        { title: "JSONL", value: "jsonl" },
        { title: "CSV", value: "csv" },
      ],
    },
  ],
  execute: (ctx) =>
    transformJsonTools(ctx.input, parseJsonTransformMode(ctx.params.mode), {
      path: ctx.params.path,
      missingBehavior: parseMissingBehavior(ctx.params.missingBehavior),
      onError: parseJsonlErrorMode(ctx.params.onError),
      targetCase: parseRenameTargetCase(ctx.params.targetCase),
      maxDepth: ctx.params.maxDepth,
      renameRules: ctx.params.renameRules,
      keySeparator: ctx.params.keySeparator,
      emptyArrayPolicy: parseEmptyArrayPolicy(ctx.params.emptyArrayPolicy),
      outputFormat: parseExplodeOutputFormat(ctx.params.outputFormat),
    }),
};
