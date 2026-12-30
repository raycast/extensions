import { CompareMode, compareText } from "../transforms/compareText";
import { MultiFindReplaceMode, multiFindReplace } from "../transforms/multiFindReplace";
import { applyTemplate } from "../transforms/template";
import { CommandDefinition } from "../types";

export const compareTextListsCommand: CommandDefinition = {
  id: "textPowerTools.compareTextLists",
  cliName: "cmd-compare-text-lists",
  title: "Compare Texts & Lists",
  category: "Filter",
  kind: "transform",
  customView: "optionList",
  lineBased: false,
  keywords: ["compare", "diff", "intersection", "union", "symmetric", "difference", "list", "set"],
  parameters: [
    {
      name: "mode",
      label: "Comparison Mode",
      type: "select",
      defaultValue: "unifiedDiff",
      options: [
        { title: "Unified Diff", value: "unifiedDiff" },
        { title: "Intersection (A ∩ B)", value: "intersection" },
        { title: "Only in First (A − B)", value: "diffFirstOnly" },
        { title: "Only in Second (B − A)", value: "diffSecondOnly" },
        { title: "Symmetric Difference (A △ B)", value: "symmetricDiff" },
        { title: "Union (A ∪ B)", value: "union" },
      ],
    },
    {
      name: "secondInput",
      label: "Second Input (optional)",
      type: "text",
      inline: false,
      multiline: true,
      defaultValue: "",
      placeholder: "Leave empty to use clipboard...",
      persist: false,
    },
    {
      name: "swapSides",
      label: "Swap Sides (A ↔ B)",
      type: "select",
      inline: false,
      defaultValue: "no",
      options: [
        { title: "No", value: "no" },
        { title: "Yes", value: "yes" },
      ],
    },
    {
      name: "ignoreWhitespace",
      label: "Ignore Whitespace",
      type: "select",
      inline: false,
      defaultValue: "no",
      options: [
        { title: "No", value: "no" },
        { title: "Yes", value: "yes" },
      ],
    },
    {
      name: "ignoreCase",
      label: "Ignore Case",
      type: "select",
      inline: false,
      defaultValue: "no",
      options: [
        { title: "No", value: "no" },
        { title: "Yes", value: "yes" },
      ],
    },
    {
      name: "dedupe",
      label: "Deduplicate Lines",
      type: "select",
      inline: false,
      defaultValue: "yes",
      options: [
        { title: "Yes", value: "yes" },
        { title: "No", value: "no" },
      ],
    },
  ],
  execute: (ctx) => {
    const secondInput = (ctx.params.secondInput ?? "") === "" ? ctx.clipboard : ctx.params.secondInput;
    const mode = (ctx.params.mode || "unifiedDiff") as CompareMode;
    return compareText(ctx.input, secondInput, {
      mode,
      swapSides: ctx.params.swapSides === "yes",
      ignoreWhitespace: ctx.params.ignoreWhitespace === "yes",
      ignoreCase: ctx.params.ignoreCase === "yes",
      dedupe: ctx.params.dedupe !== "no",
    });
  },
};

export const multiFindReplaceCommand: CommandDefinition = {
  id: "textPowerTools.multiFindReplace",
  cliName: "cmd-multi-find-replace",
  title: "Multi-Step Find & Replace",
  category: "Sanitize",
  kind: "transform",
  lineBased: false,
  keywords: ["find", "replace", "multi", "batch", "rules", "sequential", "regex", "substitute"],
  parameters: [
    {
      name: "rules",
      label: "Rules (one per line)",
      type: "text",
      required: true,
      multiline: true,
      placeholder: "find => replace",
    },
    {
      name: "ruleSeparator",
      label: "Rule Separator",
      type: "text",
      inline: false,
      defaultValue: "=>",
      placeholder: "=>",
    },
    {
      name: "mode",
      label: "Match Mode",
      type: "select",
      defaultValue: "literal",
      options: [
        { title: "Literal (Case-Sensitive)", value: "literal" },
        { title: "Literal (Case-Insensitive)", value: "literalInsensitive" },
        { title: "Regex (Case-Sensitive)", value: "regex" },
        { title: "Regex (Case-Insensitive)", value: "regexInsensitive" },
      ],
    },
  ],
  execute: (ctx) => {
    const separator =
      ctx.params.ruleSeparator === undefined || ctx.params.ruleSeparator === "" ? "=>" : ctx.params.ruleSeparator;
    const mode = (ctx.params.mode || "literal") as MultiFindReplaceMode;
    return multiFindReplace(ctx.input, ctx.params.rules ?? "", separator, mode);
  },
};

export const applyTemplateCommand: CommandDefinition = {
  id: "textPowerTools.applyTemplate",
  cliName: "cmd-apply-template",
  title: "Apply Variable Template",
  category: "Format",
  kind: "transform",
  lineBased: true,
  keywords: ["template", "format", "variable", "pattern", "number", "line", "wrap"],
  parameters: [
    {
      name: "template",
      label: "Template",
      type: "text",
      required: true,
      placeholder: "{{n}}. {{line}}",
    },
  ],
  execute: (ctx) => applyTemplate(ctx.input, ctx.params.template ?? ""),
};

export const ADVANCED_COMMANDS: CommandDefinition[] = [
  compareTextListsCommand,
  multiFindReplaceCommand,
  applyTemplateCommand,
];
