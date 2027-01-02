import { CommandDefinition } from "../types";
import { joinLinesCommand } from "./joinSplit/joinLines";
import { splitLinesCommand } from "./joinSplit/splitLines";

export { joinLinesCommand, splitLinesCommand };

export const JOIN_SPLIT_COMMANDS: CommandDefinition[] = [splitLinesCommand, joinLinesCommand];
