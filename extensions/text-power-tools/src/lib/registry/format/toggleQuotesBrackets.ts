import { ToggleQuotesBracketsMode, toggleQuotesBrackets } from "../../transforms/format/quotesBrackets";
import { CommandDefinition } from "../../types";

export const toggleQuotesBracketsCommand: CommandDefinition = {
  id: "textPowerTools.toggleQuotesBrackets",
  cliName: "cmd-toggle-quotes-brackets",
  title: "Toggle Quotes / Brackets",
  category: "Format",
  kind: "transform",
  customView: "optionList",
  keywords: [
    "quotes",
    "single",
    "double",
    "backtick",
    "guillemets",
    "brackets",
    "parentheses",
    "curly",
    "square",
    "angle",
    "toggle",
  ],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "quotesSingleDouble",
      requireInlineSelection: true,
      options: [
        { title: "Quotes: ' ↔ \"", value: "quotesSingleDouble" },
        { title: "Quotes cycle: ' → \" → ` → '", value: "quotesCycle" },
        { title: "Quotes: \"/' ↔ «» (Guillemets)", value: "quotesGuillemets" },
        { title: "Brackets: () ↔ []", value: "bracketsRoundSquare" },
        { title: "Brackets: [] ↔ {}", value: "bracketsSquareCurly" },
        { title: "Brackets: () ↔ {}", value: "bracketsRoundCurly" },
        { title: "Brackets: <> ↔ []", value: "bracketsAngle" },
        { title: "Custom Pair (open / close)", value: "customPair" },
      ],
    },
    {
      name: "customOpen",
      label: "Custom Opening Delimiter",
      type: "text",
      defaultValue: "",
      placeholder: "e.g. 【",
      required: false,
      inline: false,
    },
    {
      name: "customClose",
      label: "Custom Closing Delimiter",
      type: "text",
      defaultValue: "",
      placeholder: "e.g. 】",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => {
    const mode = (ctx.params.mode || "quotesSingleDouble") as ToggleQuotesBracketsMode;
    return {
      output: toggleQuotesBrackets(ctx.input, mode, {
        customOpen: ctx.params.customOpen,
        customClose: ctx.params.customClose,
      }),
    };
  },
};
