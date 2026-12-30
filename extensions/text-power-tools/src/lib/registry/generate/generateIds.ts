import { parseCount } from "../../params";
import { IdType, generateIds } from "../../transforms/generate/ids";
import { CommandDefinition } from "../../types";

export const generateIdsCommand: CommandDefinition = {
  id: "textPowerTools.generateIds",
  cliName: "cmd-generate-ids",
  title: "IDs (UUID, CUID, NanoID, ...)",
  category: "Generate",
  kind: "generate",
  customView: "optionList",
  keywords: ["uuid", "guid", "v4", "v7", "ulid", "cuid2", "nanoid", "id"],
  parameters: [
    {
      name: "type",
      label: "ID Type",
      type: "select",
      defaultValue: "uuidV4",
      requireInlineSelection: true,
      options: [
        { title: "UUID v4", value: "uuidV4" },
        { title: "UUID v4 (no dashes)", value: "uuidV4NoDash" },
        { title: "UUID v7", value: "uuidV7" },
        { title: "ULID", value: "ulid" },
        { title: "CUID2", value: "cuid2" },
        { title: "NanoID", value: "nanoid" },
      ],
    },
    { name: "count", label: "Count", type: "number", defaultValue: "1", required: false },
    { name: "prefix", type: "text", label: "ID Prefix", inline: false },
    { name: "separator", type: "text", label: "Between IDs", placeholder: "New line", inline: false },
  ],
  execute: (ctx) => ({
    output: generateIds((ctx.params.type as IdType) || "uuidV4", parseCount(ctx.params.count, 1))
      .split("\n")
      .map((id) => (ctx.params.prefix ?? "") + id)
      .join(ctx.params.separator || "\n"),
  }),
};
