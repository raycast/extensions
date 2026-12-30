import { parseCount } from "../../params";
import {
  STANDARD_SEQUENCES,
  SequenceOverflow,
  getDayNames,
  getMonthNames,
  repeatSequence,
} from "../../transforms/generate/sequences";
import { CommandDefinition } from "../../types";

export const insertSequenceCommand: CommandDefinition = {
  id: "textPowerTools.insertSequence",
  cliName: "cmd-insert-sequence",
  title: "Insert Predefined Sequence",
  category: "Generate",
  kind: "generate",
  customView: "optionList",
  keywords: ["sequence", "letters", "greek", "nato", "months", "days"],
  parameters: [
    {
      name: "sequence",
      label: "Sequence",
      type: "select",
      defaultValue: "lowercaseLetters",
      requireInlineSelection: true,
      options: [
        { title: "Lowercase letters (a–z)", value: "lowercaseLetters" },
        { title: "Uppercase letters (A–Z)", value: "uppercaseLetters" },
        { title: "Lowercase Greek (α–ω)", value: "lowercaseGreek" },
        { title: "Uppercase Greek (Α–Ω)", value: "uppercaseGreek" },
        { title: "NATO phonetic alphabet", value: "natoPhonetic" },
        { title: "English month names (long)", value: "monthsLongEn" },
        { title: "English month names (short)", value: "monthsShortEn" },
        { title: "Locale month names (long)", value: "monthsLongLocal" },
        { title: "Locale month names (short)", value: "monthsShortLocal" },
        { title: "English day names (long)", value: "daysLongEn" },
        { title: "English day names (short)", value: "daysShortEn" },
        { title: "Locale day names (long)", value: "daysLongLocal" },
        { title: "Locale day names (short)", value: "daysShortLocal" },
      ],
    },
    { name: "count", label: "Count (blank = full)", type: "number", defaultValue: "", required: false },
    {
      name: "startAt",
      label: "Start At (value or 1-based index)",
      type: "text",
      defaultValue: "",
      required: false,
      inline: false,
    },
    {
      name: "overflow",
      label: "Overflow",
      type: "select",
      defaultValue: "wrap",
      inline: false,
      options: [
        { title: "Wrap around", value: "wrap" },
        { title: "Stop at end", value: "stop" },
        { title: "Clamp to last item", value: "clamp" },
      ],
    },
  ],
  execute: (ctx) => {
    const seq = ctx.params.sequence || "lowercaseLetters";
    const localLocale = ctx.settings.customLocale || undefined;
    let items: readonly string[];
    if (seq === "monthsLongEn") items = getMonthNames("en-US", "long");
    else if (seq === "monthsShortEn") items = getMonthNames("en-US", "short");
    else if (seq === "monthsLongLocal") items = getMonthNames(localLocale, "long");
    else if (seq === "monthsShortLocal") items = getMonthNames(localLocale, "short");
    else if (seq === "daysLongEn") items = getDayNames("en-US", "long");
    else if (seq === "daysShortEn") items = getDayNames("en-US", "short");
    else if (seq === "daysLongLocal") items = getDayNames(localLocale, "long");
    else if (seq === "daysShortLocal") items = getDayNames(localLocale, "short");
    else items = STANDARD_SEQUENCES[seq as keyof typeof STANDARD_SEQUENCES] ?? STANDARD_SEQUENCES.lowercaseLetters;
    const count = parseCount(ctx.params.count, items.length);
    const overflow =
      ctx.params.overflow === "stop" || ctx.params.overflow === "clamp"
        ? (ctx.params.overflow as SequenceOverflow)
        : "wrap";
    return { output: repeatSequence(items, count, { startAt: ctx.params.startAt, overflow }) };
  },
};
