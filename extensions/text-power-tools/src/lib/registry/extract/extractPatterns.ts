import { ExtractPatternType, UuidVersionFilter, extractPatterns } from "../../transforms/extract";
import { CommandDefinition } from "../../types";

function parseUuidVersion(raw: string | undefined): UuidVersionFilter {
  if (raw === "1" || raw === "3" || raw === "4" || raw === "5" || raw === "6" || raw === "7" || raw === "8") {
    return raw;
  }
  return "any";
}

export const extractPatternsCommand: CommandDefinition = {
  id: "textPowerTools.extractPatterns",
  cliName: "cmd-extract-patterns",
  title: "Extract Patterns",
  category: "Extract",
  kind: "transform",
  customView: "optionList",
  keywords: [
    "extract",
    "email",
    "url",
    "ip",
    "ipv4",
    "ipv6",
    "number",
    "date",
    "path",
    "mention",
    "hashtag",
    "uuid",
    "color",
    "hex",
    "rgb",
    "hsl",
  ],
  parameters: [
    {
      name: "pattern",
      label: "Pattern",
      type: "select",
      defaultValue: "emails",
      required: true,
      options: [
        { title: "Emails", value: "emails" },
        { title: "URLs", value: "urls" },
        { title: "IP Addresses (IPv4 & IPv6)", value: "ips" },
        { title: "Numbers", value: "numbers" },
        { title: "Dates", value: "dates" },
        { title: "File Paths (Unix & Windows)", value: "filepaths" },
        { title: "Mentions (@handle)", value: "mentions" },
        { title: "Hashtags (#tag)", value: "hashtags" },
        { title: "UUIDs", value: "uuids" },
        { title: "Color Codes (hex, rgb, hsl)", value: "colors" },
      ],
    },
    {
      name: "unique",
      label: "Unique Only",
      type: "select",
      defaultValue: "no",
      options: [
        { title: "No (keep duplicates)", value: "no" },
        { title: "Yes (deduplicate)", value: "yes" },
      ],
    },
    {
      name: "uuidVersion",
      label: "UUID Version",
      type: "select",
      defaultValue: "any",
      inline: false,
      options: [
        { title: "Any version", value: "any" },
        { title: "Version 1", value: "1" },
        { title: "Version 3", value: "3" },
        { title: "Version 4", value: "4" },
        { title: "Version 5", value: "5" },
        { title: "Version 6", value: "6" },
        { title: "Version 7", value: "7" },
        { title: "Version 8", value: "8" },
      ],
    },
  ],
  execute: (ctx) =>
    extractPatterns(ctx.input, (ctx.params.pattern as ExtractPatternType) || "emails", ctx.params.unique === "yes", {
      uuidVersion: parseUuidVersion(ctx.params.uuidVersion),
    }),
};
