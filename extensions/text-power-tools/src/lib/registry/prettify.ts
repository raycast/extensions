import { CommandDefinition } from "../types";
import { PrettifyIndent, PrettifyLanguage, PrettifyMode, prettifyMinify } from "../transforms/prettify";

function parseLanguage(raw: string | undefined): PrettifyLanguage | "auto" {
  if (raw === "auto" || raw === "sql" || raw === "javascript" || raw === "html" || raw === "css" || raw === "xml") {
    return raw;
  }
  return "json";
}

function parseMode(raw: string | undefined): PrettifyMode {
  return raw === "minify" ? "minify" : "prettify";
}

function parseIndent(raw: string | undefined): PrettifyIndent {
  if (raw === "4" || raw === "tab") {
    return raw;
  }
  return "2";
}

export const prettifyMinifyCommand: CommandDefinition = {
  id: "textPowerTools.prettifyMinify",
  cliName: "cmd-prettify-minify",
  title: "Prettify / Minify Code",
  category: "PrettifyMinify",
  kind: "transform",
  lineBased: false,
  customView: "optionList",
  keywords: [
    "beautify",
    "format",
    "minify",
    "compact",
    "json",
    "sql",
    "javascript",
    "js",
    "html",
    "css",
    "xml",
    "auto",
  ],
  parameters: [
    {
      name: "language",
      label: "Language",
      type: "select",
      defaultValue: "json",
      options: [
        { title: "JSON", value: "json" },
        { title: "SQL", value: "sql" },
        { title: "JavaScript", value: "javascript" },
        { title: "HTML", value: "html" },
        { title: "CSS", value: "css" },
        { title: "XML", value: "xml" },
      ],
    },
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "prettify",
      options: [
        { title: "Prettify", value: "prettify" },
        { title: "Minify", value: "minify" },
      ],
    },
    {
      name: "indent",
      label: "Indentation",
      type: "select",
      defaultValue: "2",
      options: [
        { title: "2 spaces", value: "2" },
        { title: "4 spaces", value: "4" },
        { title: "Tab", value: "tab" },
      ],
    },
    {
      name: "autoDetect",
      label: "Auto-detect Language",
      type: "select",
      defaultValue: "no",
      inline: false,
      persist: false,
      options: [
        { title: "No (use selected language)", value: "no" },
        { title: "Yes (detect from input)", value: "yes" },
      ],
    },
  ],
  execute: (ctx) =>
    prettifyMinify(
      ctx.input,
      ctx.params.autoDetect === "yes" ? "auto" : parseLanguage(ctx.params.language),
      parseMode(ctx.params.mode),
      parseIndent(ctx.params.indent),
    ),
};

export const PRETTIFY_COMMANDS: CommandDefinition[] = [prettifyMinifyCommand];
