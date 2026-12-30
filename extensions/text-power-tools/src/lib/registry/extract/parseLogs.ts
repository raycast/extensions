import { LogErrorMode, LogInputFormat, LogOutputFormat, parseLogs } from "../../transforms/logParser";
import { CommandDefinition } from "../../types";

function parseLogFormat(raw: string | undefined): LogInputFormat {
  if (raw === "jsonl" || raw === "kv" || raw === "stackTrace") {
    return raw;
  }
  return "auto";
}

function parseLogOutputFormat(raw: string | undefined): LogOutputFormat {
  if (raw === "table" || raw === "json") {
    return raw;
  }
  return "lines";
}

function parseLogErrorMode(raw: string | undefined): LogErrorMode {
  if (raw === "strict") {
    return "strict";
  }
  return "skip";
}

export const parseLogsCommand: CommandDefinition = {
  id: "textPowerTools.parseLogs",
  cliName: "cmd-parse-logs",
  title: "Parse Logs (JSONL / KV)",
  category: "Extract",
  kind: "transform",
  lineBased: false,
  customView: "optionList",
  keywords: [
    "log",
    "logs",
    "jsonl",
    "ndjson",
    "kv",
    "key",
    "value",
    "parse",
    "extract",
    "structured",
    "stack",
    "trace",
    "stacktrace",
    "error",
    "path",
  ],
  parameters: [
    {
      name: "format",
      label: "Input Format",
      type: "select",
      defaultValue: "auto",
      options: [
        { title: "Auto-detect", value: "auto" },
        { title: "JSONL (JSON Lines)", value: "jsonl" },
        { title: "Key=Value (logfmt)", value: "kv" },
        { title: "Stack Trace / Error Paths", value: "stackTrace" },
      ],
    },
    {
      name: "fields",
      label: "Fields (comma-separated, blank = all)",
      type: "text",
      placeholder: "e.g. ts,level,msg",
      required: false,
    },
    {
      name: "outputFormat",
      label: "Output Format",
      type: "select",
      defaultValue: "lines",
      options: [
        { title: "Lines", value: "lines" },
        { title: "Markdown Table", value: "table" },
        { title: "JSON Array", value: "json" },
      ],
    },
    {
      name: "onError",
      label: "On Invalid Line",
      type: "select",
      defaultValue: "skip",
      options: [
        { title: "Skip invalid lines (warn line numbers)", value: "skip" },
        { title: "Strict (throw error)", value: "strict" },
      ],
    },
    {
      name: "excludeLibraries",
      label: "Exclude Library Frames",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No (keep all frames)", value: "no" },
        { title: "Yes (filter node_modules / site-packages / stdlib)", value: "yes" },
      ],
    },
  ],
  execute: (ctx) =>
    parseLogs(ctx.input, {
      format: parseLogFormat(ctx.params.format),
      fields: ctx.params.fields,
      outputFormat: parseLogOutputFormat(ctx.params.outputFormat),
      onError: parseLogErrorMode(ctx.params.onError),
      excludeLibraries: ctx.params.excludeLibraries === "yes",
    }),
};
