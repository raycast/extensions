import { MAX_LOREM_COUNT, parseCount } from "../params";
import { generateLoremIpsum } from "../transforms/generateLorem";
import { CommandDefinition } from "../types";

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
      parseCount(ctx.params.count, 1, MAX_LOREM_COUNT),
      ctx.settings,
    ),
  }),
};

export const GENERATE_LOREM_COMMANDS: CommandDefinition[] = [generateLoremIpsumCommand];
