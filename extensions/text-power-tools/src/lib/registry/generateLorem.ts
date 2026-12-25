import { CommandDefinition } from "../types";
import { generateLoremIpsum } from "../transforms/generateLorem";

function parseCount(raw: string | undefined, fallback = 5): number {
  const n = raw === undefined || raw === "" ? fallback : Number.parseInt(raw, 10);
  if (Number.isNaN(n) || n < 1) {
    throw new Error("Count must be a positive integer.");
  }
  return n;
}

export const generateLoremIpsumCommand: CommandDefinition = {
  id: "textPowerTools.generateLoremIpsum",
  title: "Generate Lorem Ipsum",
  category: "GenerateFakeData",
  kind: "generate",
  keywords: ["lorem", "ipsum", "placeholder", "sentence", "paragraph"],
  parameters: [
    {
      name: "kind",
      label: "Type",
      type: "select",
      defaultValue: "paragraph",
      options: [
        { title: "Paragraph(s)", value: "paragraph" },
        { title: "Sentence(s)", value: "sentence" },
      ],
    },
    { name: "count", label: "Count", type: "number", defaultValue: "1", required: false },
  ],
  execute: (ctx) => ({
    output: generateLoremIpsum(
      ctx.params.kind === "sentence" ? "sentence" : "paragraph",
      parseCount(ctx.params.count, 1),
      ctx.settings,
    ),
  }),
};

export const GENERATE_LOREM_COMMANDS: CommandDefinition[] = [generateLoremIpsumCommand];
