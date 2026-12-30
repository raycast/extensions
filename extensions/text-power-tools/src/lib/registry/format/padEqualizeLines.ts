import { parseIntParam } from "../../params";
import { PadEqualizeMode, WidthMetric, padEqualizeLines } from "../../transforms/format/padEqualize";
import { CommandDefinition } from "../../types";

export const padEqualizeLinesCommand: CommandDefinition = {
  id: "textPowerTools.padEqualizeLines",
  cliName: "cmd-pad-equalize-lines",
  title: "Pad / Equalize Lines",
  category: "Format",
  kind: "transform",
  keywords: ["pad", "equalize", "left", "right", "center", "align", "width"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "padStart",
      requireInlineSelection: true,
      options: [
        { title: "Pad start (left)", value: "padStart" },
        { title: "Pad end (right)", value: "padEnd" },
        { title: "Equalize left (pad end)", value: "equalizeLeft" },
        { title: "Equalize right (pad start)", value: "equalizeRight" },
        { title: "Equalize center", value: "equalizeCenter" },
      ],
    },
    {
      name: "length",
      label: "Target Length (padStart / padEnd)",
      type: "number",
      required: false,
      placeholder: "10",
    },
    {
      name: "padString",
      label: "Pad String (optional)",
      type: "text",
      required: false,
      placeholder: "Default pad char",
    },
    {
      name: "widthMetric",
      label: "Width Metric",
      type: "select",
      defaultValue: "grapheme",
      inline: false,
      options: [
        { title: "Grapheme count", value: "grapheme" },
        { title: "Display column width (CJK / emoji)", value: "display" },
      ],
    },
  ],
  execute: (ctx) => {
    const mode = (ctx.params.mode || "padStart") as PadEqualizeMode;
    let length: number | undefined;
    if (mode === "padStart" || mode === "padEnd") {
      if ((ctx.params.length?.trim() ?? "") === "") {
        throw new Error("Target length is required for padStart and padEnd modes.");
      }
      length = parseIntParam(ctx.params.length, 0, "Target length");
    }
    const widthMetric: WidthMetric = ctx.params.widthMetric === "display" ? "display" : "grapheme";
    return {
      output: padEqualizeLines(
        ctx.input,
        mode,
        length,
        ctx.params.padString || ctx.settings.defaultPadString || " ",
        widthMetric,
      ),
    };
  },
};
