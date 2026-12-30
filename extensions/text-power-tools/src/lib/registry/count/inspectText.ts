import { InspectTextMode, inspectText } from "../../transforms/inspectText";
import { CommandDefinition } from "../../types";

export const inspectTextCommand: CommandDefinition = {
  id: "textPowerTools.inspectText",
  cliName: "cmd-inspect-text",
  lineBased: false,
  title: "Inspect Text & Invisible Chars",
  category: "Count",
  kind: "transform",
  customView: "optionList",
  keywords: [
    "inspect",
    "unicode",
    "invisible",
    "zero-width",
    "zwsp",
    "bom",
    "nbsp",
    "homoglyph",
    "codepoint",
    "bytes",
    "debug",
  ],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "summary",
      options: [
        { title: "Summary & suspicious chars audit", value: "summary" },
        { title: "Code points & UTF-8 bytes table", value: "codePoints" },
        { title: "Reveal / escape invisible chars", value: "escapeInvisibles" },
      ],
    },
  ],
  execute: (ctx) => {
    const mode: InspectTextMode =
      ctx.params.mode === "codePoints" || ctx.params.mode === "escapeInvisibles" ? ctx.params.mode : "summary";
    return inspectText(ctx.input, mode);
  },
};
