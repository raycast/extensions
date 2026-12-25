import { CASE_COMMANDS } from "./registry/case";
import { ENCODE_COMMANDS } from "./registry/encode";
import { FILTER_COMMANDS } from "./registry/filter";
import { FORMAT_COMMANDS } from "./registry/format";
import { GENERATE_COMMANDS } from "./registry/generate";
import { GENERATE_COORDINATE_COMMANDS } from "./registry/generateCoordinates";
import { GENERATE_LOREM_COMMANDS } from "./registry/generateLorem";
import { GENERATE_NUMBER_COMMANDS } from "./registry/generateNumbers";
import { NUMBER_COMMANDS } from "./registry/numbers";
import { REMOVE_COMMANDS } from "./registry/remove";
import { SLOT_COMMANDS } from "./registry/slots";
import { SORT_COMMANDS } from "./registry/sort";
import { CommandCategoryId, CommandDefinition } from "./types";

export const ALL_COMMANDS: CommandDefinition[] = [
  ...FILTER_COMMANDS,
  ...FORMAT_COMMANDS,
  ...CASE_COMMANDS,
  ...SORT_COMMANDS,
  ...REMOVE_COMMANDS,
  ...GENERATE_COMMANDS,
  ...GENERATE_NUMBER_COMMANDS,
  ...GENERATE_COORDINATE_COMMANDS,
  ...GENERATE_LOREM_COMMANDS,
  ...SLOT_COMMANDS,
  ...NUMBER_COMMANDS,
  ...ENCODE_COMMANDS,
];

export const COMMAND_MAP: Map<string, CommandDefinition> = new Map(ALL_COMMANDS.map((cmd) => [cmd.id, cmd]));

export function getCommandsByCategories(categories: CommandCategoryId[]): CommandDefinition[] {
  const allowed = new Set(categories);
  return ALL_COMMANDS.filter((cmd) => allowed.has(cmd.category));
}
