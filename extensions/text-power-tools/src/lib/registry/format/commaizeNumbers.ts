import { DigitSystem, commaizeNumbers } from "../../transforms/numbers";
import { CommandDefinition } from "../../types";

export const commaizeNumbersCommand: CommandDefinition = {
  id: "textPowerTools.commaizeNumbers",
  cliName: "cmd-commaize-numbers",
  title: "Commaize / Format Numbers",
  category: "Format",
  kind: "transform",
  customView: "optionList",
  keywords: ["comma", "commaize", "thousands", "separator", "format", "number", "numeric", "persian", "arabic"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "add",
      options: [
        { title: "Add separators", value: "add" },
        { title: "Remove separators", value: "remove" },
      ],
    },
    {
      name: "separator",
      label: "Separator",
      type: "select",
      defaultValue: ",",
      options: [
        { title: "Comma (,)", value: "," },
        { title: "Underscore (_)", value: "_" },
        { title: "Space ( )", value: " " },
      ],
    },
    {
      name: "digits",
      label: "Digits",
      type: "select",
      defaultValue: "latin",
      inline: false,
      options: [
        { title: "Latin (0-9)", value: "latin" },
        { title: "Persian (۰-۹)", value: "persian" },
        { title: "Arabic-Indic (٠-٩)", value: "arabic" },
      ],
    },
    {
      name: "decimalSeparator",
      label: "Decimal Separator",
      type: "text",
      defaultValue: ".",
      placeholder: ". (or ٫ for Persian/Arabic)",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => {
    const digits: DigitSystem =
      ctx.params.digits === "persian" || ctx.params.digits === "arabic" ? ctx.params.digits : "latin";
    return {
      output: commaizeNumbers(
        ctx.input,
        ctx.params.mode === "remove" ? "remove" : "add",
        ctx.params.separator === "_" || ctx.params.separator === " " ? ctx.params.separator : ",",
        digits,
        ctx.params.decimalSeparator || ".",
      ),
    };
  },
};
