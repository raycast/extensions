import { MAX_LOREM_COUNT, parseCount, parseIntParam } from "../../params";
import { FakeThingsTextField, generateFakeThingsTextWithMeta } from "../../transforms/faker/thingsText";
import { CommandDefinition } from "../../types";

export const generateFakeThingsTextCommand: CommandDefinition = {
  id: "textPowerTools.generateFakeThingsText",
  cliName: "cmd-generate-fake-things-text",
  title: "Generate Fake Things & Text",
  category: "Generate",
  kind: "generate",
  customView: "optionList",
  keywords: [
    "faker",
    "fake",
    "color",
    "cmyk",
    "food",
    "animal",
    "word",
    "sentence",
    "paragraph",
    "lorem",
    "ipsum",
    "isbn",
    "imei",
    "company",
  ],
  parameters: [
    {
      name: "field",
      label: "Field",
      type: "select",
      defaultValue: "loremParagraph",
      requireInlineSelection: true,
      options: [
        { title: "Color", value: "color" },
        { title: "Color (CMYK)", value: "colorCmyk" },
        { title: "Food", value: "food" },
        { title: "Animal", value: "animal" },
        { title: "Word", value: "word" },
        { title: "Sentence", value: "sentence" },
        { title: "Paragraph", value: "paragraph" },
        { title: "Lorem Sentence", value: "loremSentence" },
        { title: "Lorem Paragraph", value: "loremParagraph" },
        { title: "ISBN-13", value: "isbn" },
        { title: "IMEI (Luhn)", value: "imei" },
        { title: "Company Name", value: "company" },
      ],
    },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
    {
      name: "maxChars",
      label: "Max Characters (0 = unlimited)",
      type: "number",
      defaultValue: "0",
      required: false,
      inline: false,
    },
    {
      name: "exactWordCount",
      label: "Exact Word Count (0 = default)",
      type: "number",
      defaultValue: "0",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => {
    const field = (ctx.params.field as FakeThingsTextField) || "loremParagraph";
    const max = field === "loremSentence" || field === "loremParagraph" ? MAX_LOREM_COUNT : undefined;
    const maxChars = parseIntParam(ctx.params.maxChars, 0, "Max Characters");
    const exactWordCount = parseIntParam(ctx.params.exactWordCount, 0, "Exact Word Count");
    const result = generateFakeThingsTextWithMeta(field, parseCount(ctx.params.count, 5, max), ctx.settings, {
      maxChars,
      exactWordCount,
    });
    return result.warning ? { output: result.output, warning: result.warning } : { output: result.output };
  },
};
