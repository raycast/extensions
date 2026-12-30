import {
  UnicodeNormalizeForm,
  UnicodeNormalizeReport,
  formatUnicodeNormalizationChanges,
  unicodeNormalizeLines,
} from "../../transforms/sanitize/unicodeNormalize";
import { CommandDefinition } from "../../types";

export const unicodeNormalizeCommand: CommandDefinition = {
  id: "textPowerTools.unicodeNormalize",
  cliName: "cmd-unicode-normalize",
  title: "Unicode Normalize",
  category: "Sanitize",
  kind: "transform",
  customView: "optionList",
  keywords: ["unicode", "normalize", "nfc", "nfd", "nfkc", "nfkd"],
  parameters: [
    {
      name: "form",
      label: "Form",
      type: "select",
      defaultValue: "nfc",
      required: true,
      options: [
        { title: "NFC", value: "nfc" },
        { title: "NFD", value: "nfd" },
        { title: "NFKC", value: "nfkc" },
        { title: "NFKD", value: "nfkd" },
      ],
    },
    {
      name: "report",
      label: "Report",
      type: "select",
      defaultValue: "transformed",
      inline: false,
      options: [
        { title: "Transformed text", value: "transformed" },
        { title: "Changed characters only", value: "changedOnly" },
      ],
    },
    {
      name: "normalizePersian",
      label: "Normalize Persian Letters (ي→ی, ك→ک)",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No (keep Arabic letters)", value: "no" },
        { title: "Yes (ي→ی, ك→ک)", value: "yes" },
      ],
    },
  ],
  execute: (ctx) => {
    const form = (ctx.params.form as UnicodeNormalizeForm) || "nfc";
    const report: UnicodeNormalizeReport = ctx.params.report === "changedOnly" ? "changedOnly" : "transformed";
    const options = { normalizePersian: ctx.params.normalizePersian === "yes" };
    const output = unicodeNormalizeLines(ctx.input, form, options);
    if (report === "changedOnly") {
      const changes = formatUnicodeNormalizationChanges(ctx.input, form, options);
      return {
        output,
        report: changes.changeCount === 0 ? "No characters changed." : changes.output,
        message: `${changes.changeCount} changed character${changes.changeCount === 1 ? "" : "s"}`,
      };
    }
    return { output };
  },
};
