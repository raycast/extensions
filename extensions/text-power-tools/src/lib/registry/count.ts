import { CommandDefinition } from "../types";
import { countStatsCommand } from "./count/countStats";
import { deduplicateLinesCommand } from "./count/deduplicateLines";
import { inspectTextCommand } from "./count/inspectText";
import { keepRandomLinesCommand } from "./count/keepRandomLines";

export { countStatsCommand, deduplicateLinesCommand, inspectTextCommand, keepRandomLinesCommand };

export const COUNT_COMMANDS: CommandDefinition[] = [
  countStatsCommand,
  deduplicateLinesCommand,
  keepRandomLinesCommand,
  inspectTextCommand,
];
