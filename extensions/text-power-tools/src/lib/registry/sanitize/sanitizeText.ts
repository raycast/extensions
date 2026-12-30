import { SanitizeTextMode, parseAllowedControlChars, sanitizeText } from "../../transforms/sanitize/sanitizeText";
import { CommandDefinition } from "../../types";

export const sanitizeTextCommand: CommandDefinition = {
  id: "textPowerTools.sanitizeText",
  cliName: "cmd-sanitize-text",
  title: "Sanitize Text",
  category: "Sanitize",
  kind: "transform",
  customView: "optionList",
  keywords: ["sanitize", "strip", "html", "tags", "ansi", "control", "ascii", "diacritics", "accents", "latinize"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "ansiAndControl",
      options: [
        { title: "ANSI escape codes & control chars", value: "ansiAndControl" },
        { title: "ANSI escape codes only", value: "ansi" },
        { title: "Control characters only", value: "control" },
        { title: "Invisible characters (selective)", value: "invisible" },
        { title: "Strip HTML tags", value: "htmlTags" },
        { title: "Remove non-ASCII characters", value: "nonAscii" },
        { title: "Remove diacritics / accents", value: "diacritics" },
      ],
    },
    {
      name: "allowedControl",
      label: "Allowed Control Characters",
      type: "text",
      defaultValue: "tab,newline",
      placeholder: "tab,newline,cr or none",
      required: false,
      inline: false,
    },
    {
      name: "removeZwsp",
      label: "Remove Zero-Width Space (U+200B)",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No", value: "no" },
        { title: "Yes", value: "yes" },
      ],
    },
    {
      name: "removeBom",
      label: "Remove BOM (U+FEFF)",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No", value: "no" },
        { title: "Yes", value: "yes" },
      ],
    },
    {
      name: "preserveZwnj",
      label: "Preserve Persian ZWNJ (U+200C)",
      type: "select",
      defaultValue: "yes",
      inline: false,
      options: [
        { title: "Yes", value: "yes" },
        { title: "No (remove)", value: "no" },
      ],
    },
    {
      name: "preserveEmojiZwj",
      label: "Preserve Emoji ZWJ (U+200D)",
      type: "select",
      defaultValue: "yes",
      inline: false,
      options: [
        { title: "Yes", value: "yes" },
        { title: "No (remove)", value: "no" },
      ],
    },
  ],
  execute: (ctx) => {
    const mode = (ctx.params.mode as SanitizeTextMode) || "ansiAndControl";
    const allowedControl = ctx.params.allowedControl ?? "tab,newline";
    const invisibleOptions = {
      removeZwsp: ctx.params.removeZwsp === "yes",
      removeBom: ctx.params.removeBom === "yes",
      preserveZwnj: ctx.params.preserveZwnj !== "no",
      preserveEmojiZwj: ctx.params.preserveEmojiZwj !== "no",
    };
    const output = sanitizeText(ctx.input, mode, allowedControl, invisibleOptions);
    if (mode === "control" || mode === "ansiAndControl") {
      const { labels } = parseAllowedControlChars(allowedControl);
      const allowedSummary = labels.length > 0 ? labels.join(", ") : "none";
      return { output, message: `Allowed control chars preserved: ${allowedSummary}` };
    }
    return { output };
  },
};
