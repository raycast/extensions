import { parseStrictFiniteNumber } from "../../params";
import { ColorTarget, convertColor } from "../../transforms/convert/color";
import { CssUnit, convertCssUnits } from "../../transforms/convert/cssUnits";
import { CommandDefinition } from "../../types";

function parseColorTarget(raw: string | undefined): ColorTarget {
  if (
    raw === "hex8" ||
    raw === "hex3" ||
    raw === "hex4" ||
    raw === "rgb" ||
    raw === "rgba" ||
    raw === "hsl" ||
    raw === "hsla"
  ) {
    return raw;
  }
  return "hex6";
}

function parseCssUnit(raw: string | undefined): CssUnit {
  if (raw === "px" || raw === "em" || raw === "pt") {
    return raw;
  }
  return "rem";
}

export const convertColorCommand: CommandDefinition = {
  id: "textPowerTools.convertColor",
  cliName: "cmd-convert-color",
  title: "Convert Color Format",
  category: "Convert",
  kind: "transform",
  customView: "optionList",
  keywords: ["color", "colour", "hex", "rgb", "rgba", "hsl", "hsla", "css", "px", "em", "rem", "pt", "unit", "convert"],
  parameters: [
    {
      name: "target",
      label: "Target Format",
      type: "select",
      defaultValue: "hex6",
      options: [
        { title: "HEX (#rrggbb)", value: "hex6" },
        { title: "HEX8 (#rrggbbaa)", value: "hex8" },
        { title: "HEX3 (#rgb)", value: "hex3" },
        { title: "HEX4 (#rgba)", value: "hex4" },
        { title: "RGB", value: "rgb" },
        { title: "RGBA", value: "rgba" },
        { title: "HSL", value: "hsl" },
        { title: "HSLA", value: "hsla" },
        { title: "CSS Units (px / em / rem / pt)", value: "cssUnits" },
      ],
    },
    {
      name: "cssTargetUnit",
      label: "CSS Target Unit",
      type: "select",
      defaultValue: "rem",
      inline: false,
      options: [
        { title: "rem", value: "rem" },
        { title: "px", value: "px" },
        { title: "em", value: "em" },
        { title: "pt", value: "pt" },
      ],
    },
    {
      name: "rootFontSize",
      label: "Root Font Size (px)",
      type: "float",
      defaultValue: "16",
      required: false,
      inline: false,
    },
    {
      name: "parentFontSize",
      label: "Parent Font Size (px)",
      type: "float",
      defaultValue: "16",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => {
    if (ctx.params.target === "cssUnits") {
      return convertCssUnits(ctx.input, parseCssUnit(ctx.params.cssTargetUnit), {
        rootFontSize: parseStrictFiniteNumber(ctx.params.rootFontSize, 16, "Root font size"),
        parentFontSize: parseStrictFiniteNumber(ctx.params.parentFontSize, 16, "Parent font size"),
      });
    }
    return convertColor(ctx.input, parseColorTarget(ctx.params.target), ctx.settings);
  },
};
