import { CommandDefinition } from "../types";
import { extractInformationCommand } from "./extract/extractInformation";
import { extractPatternsCommand } from "./extract/extractPatterns";
import { parseLogsCommand } from "./extract/parseLogs";
import { regexTesterCommand } from "./extract/regexTester";

export { extractInformationCommand, extractPatternsCommand, parseLogsCommand, regexTesterCommand };

export const EXTRACT_COMMANDS: CommandDefinition[] = [
  extractInformationCommand,
  extractPatternsCommand,
  regexTesterCommand,
  parseLogsCommand,
];
