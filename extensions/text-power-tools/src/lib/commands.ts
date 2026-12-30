import { CommandBrowserSection } from "./commandSections";
import { ADVANCED_COMMANDS } from "./registry/advanced";
import { CASE_COMMANDS } from "./registry/case";
import { CONVERT_COMMANDS } from "./registry/convert";
import { COUNT_COMMANDS } from "./registry/count";
import { ENCODE_COMMANDS } from "./registry/encode";
import { EXTRACT_COMMANDS } from "./registry/extract";
import { FILTER_COMMANDS } from "./registry/filter";
import { FORMAT_COMMANDS } from "./registry/format";
import { GENERATE_COMMANDS } from "./registry/generate";
import { GENERATE_FAKE_COMMANDS } from "./registry/generateFake";
import { JOIN_SPLIT_COMMANDS } from "./registry/joinSplit";
import { JSON_YAML_COMMANDS } from "./registry/jsonYaml";
import { PRETTIFY_COMMANDS } from "./registry/prettify";
import { SANITIZE_COMMANDS } from "./registry/sanitize";
import { SLOT_COMMANDS } from "./registry/slots";
import { SORT_COMMANDS } from "./registry/sort";
import { CATEGORY_LABELS, CommandCategoryId, CommandDefinition } from "./types";

export const ALL_COMMANDS: CommandDefinition[] = [
  ...COUNT_COMMANDS,
  ...SORT_COMMANDS,
  ...CASE_COMMANDS,
  ...PRETTIFY_COMMANDS,
  ...SANITIZE_COMMANDS,
  ...EXTRACT_COMMANDS,
  ...FILTER_COMMANDS,
  ...CONVERT_COMMANDS,
  ...FORMAT_COMMANDS,
  ...JOIN_SPLIT_COMMANDS,
  ...ENCODE_COMMANDS,
  ...JSON_YAML_COMMANDS,
  ...GENERATE_COMMANDS,
  ...GENERATE_FAKE_COMMANDS,
  ...SLOT_COMMANDS,
  ...ADVANCED_COMMANDS,
];

export const COMMAND_SECTIONS: CommandBrowserSection[] = (
  Object.entries(CATEGORY_LABELS) as Array<[CommandCategoryId, string]>
).flatMap(([category, title]) => {
  const commands = ALL_COMMANDS.filter((cmd) => cmd.category === category);
  return commands.length > 0 ? [{ key: category, title, commands }] : [];
});

export function getCommandsByCategories(categories: CommandCategoryId[]): CommandDefinition[] {
  const allowed = new Set(categories);
  return ALL_COMMANDS.filter((cmd) => allowed.has(cmd.category));
}
