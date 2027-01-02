import { parseIntParam } from "../../params";
import { MarkdownToolMode, transformMarkdown } from "../../transforms/markdownTools";
import { CommandDefinition } from "../../types";

const MARKDOWN_TOOL_MODES: readonly MarkdownToolMode[] = [
  "mdToHtml",
  "htmlToMd",
  "stripMarkdown",
  "extractLinks",
  "extractCodeBlocks",
  "generateToc",
];

function parseMarkdownToolMode(raw: string | undefined): MarkdownToolMode {
  if (raw && (MARKDOWN_TOOL_MODES as readonly string[]).includes(raw)) {
    return raw as MarkdownToolMode;
  }
  return "mdToHtml";
}

export const markdownToolsCommand: CommandDefinition = {
  id: "textPowerTools.markdownTools",
  cliName: "cmd-markdown-tools",
  title: "Markdown Tools",
  category: "Convert",
  kind: "transform",
  lineBased: false,
  customView: "optionList",
  keywords: ["markdown", "md", "html", "strip", "links", "code", "blocks", "toc", "headings", "extract", "convert"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "mdToHtml",
      options: [
        { title: "Markdown → HTML", value: "mdToHtml" },
        { title: "HTML → Markdown", value: "htmlToMd" },
        { title: "Strip Markdown (Plain Text)", value: "stripMarkdown" },
        { title: "Extract Links", value: "extractLinks" },
        { title: "Extract Code Blocks", value: "extractCodeBlocks" },
        { title: "Generate Table of Contents", value: "generateToc" },
      ],
    },
    {
      name: "maxDepth",
      label: "Max Heading Depth (for TOC)",
      type: "number",
      defaultValue: "3",
      required: false,
      inline: false,
    },
    {
      name: "codeLanguage",
      label: "Code Block Language Filter",
      type: "text",
      defaultValue: "",
      placeholder: "e.g. bash,python",
      required: false,
      inline: false,
    },
    {
      name: "stripFences",
      label: "Strip Code Fences",
      type: "select",
      defaultValue: "no",
      required: false,
      inline: false,
      options: [
        { title: "No (keep fences)", value: "no" },
        { title: "Yes (strip fences)", value: "yes" },
      ],
    },
  ],
  execute: (ctx) =>
    transformMarkdown(ctx.input, parseMarkdownToolMode(ctx.params.mode), {
      maxDepth: parseIntParam(ctx.params.maxDepth, 3, "Max Depth"),
      codeLanguage: ctx.params.codeLanguage,
      stripFences: ctx.params.stripFences === "yes" ? true : ctx.params.stripFences === "no" ? false : undefined,
    }),
};
