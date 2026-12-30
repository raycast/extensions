import { NamedGroupsFormat, extractInformation } from "../../transforms/extract";
import { CommandDefinition } from "../../types";

export const extractInformationCommand: CommandDefinition = {
  id: "textPowerTools.extractInformation",
  cliName: "cmd-extract-information",
  title: "Extract Info (Regex)",
  category: "Extract",
  kind: "transform",
  keywords: ["regex", "extract", "capture", "replace"],
  parameters: [
    {
      name: "filter",
      label: "Filter Regex",
      type: "text",
      placeholder: "e.g. id=(\\d+)",
      required: true,
      historyKey: "history.extractInfo-filter",
    },
    {
      name: "replacement",
      label: "Replacement Rule",
      type: "text",
      placeholder: "e.g. $1",
      required: true,
      historyKey: "history.extractInfo-replacement",
    },
    {
      name: "includePosition",
      label: "Include Position (line:col)",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No", value: "no" },
        { title: "Yes (1-based line:col)", value: "yes" },
      ],
    },
    {
      name: "namedGroupsFormat",
      label: "Named Groups Format",
      type: "select",
      defaultValue: "off",
      inline: false,
      options: [
        { title: "Off (use replacement rule)", value: "off" },
        { title: "CSV", value: "csv" },
        { title: "TSV", value: "tsv" },
        { title: "Markdown Table", value: "markdown" },
      ],
    },
  ],
  execute: (ctx) => {
    const rawFmt = ctx.params.namedGroupsFormat;
    const namedGroupsFormat: NamedGroupsFormat =
      rawFmt === "csv" || rawFmt === "tsv" || rawFmt === "markdown" ? rawFmt : "off";
    return extractInformation(ctx.input, ctx.params.filter ?? "", ctx.params.replacement ?? "", ctx.settings, {
      includePosition: ctx.params.includePosition === "yes",
      namedGroupsFormat,
    });
  },
};
