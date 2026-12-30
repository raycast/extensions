import { parseIntParam } from "../../params";
import { shuffleLines } from "../../transforms/sort/basic";
import { CommandDefinition } from "../../types";

export const shuffleLinesCommand: CommandDefinition = {
  id: "textPowerTools.shuffleLines",
  cliName: "cmd-shuffle-lines",
  title: "Shuffle Lines",
  category: "Sort",
  kind: "transform",
  instant: true,
  parameters: [
    { name: "fixedStart", label: "Keep First Lines", type: "number", defaultValue: "0", inline: false },
    { name: "fixedEnd", label: "Keep Last Lines", type: "number", defaultValue: "0", inline: false },
  ],
  keywords: ["random", "randomize", "shuffle"],
  execute: (ctx) => ({
    output: shuffleLines(
      ctx.input,
      parseIntParam(ctx.params.fixedStart, 0, "First lines"),
      parseIntParam(ctx.params.fixedEnd, 0, "Last lines"),
    ),
  }),
};
