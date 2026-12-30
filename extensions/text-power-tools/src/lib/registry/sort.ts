import { CommandDefinition } from "../types";
import { reverseLinesCommand } from "./sort/reverseLines";
import { shuffleLinesCommand } from "./sort/shuffleLines";
import { sortJsonKeysCommand } from "./sort/sortJsonKeys";
import { sortLinesCommand } from "./sort/sortLines";
import { sortLinesAtColumnCommand } from "./sort/sortLinesAtColumn";
import { sortLineWordsCommand } from "./sort/sortLineWords";

export {
  reverseLinesCommand,
  shuffleLinesCommand,
  sortJsonKeysCommand,
  sortLinesAtColumnCommand,
  sortLinesCommand,
  sortLineWordsCommand,
};

export const SORT_COMMANDS: CommandDefinition[] = [
  sortLinesCommand,
  sortLinesAtColumnCommand,
  sortLineWordsCommand,
  sortJsonKeysCommand,
  reverseLinesCommand,
  shuffleLinesCommand,
];
