import { CommandDefinition } from "../types";
import { cleanWhitespaceCommand } from "./sanitize/cleanWhitespace";
import { findReplaceCommand } from "./sanitize/findReplace";
import { redactObfuscateCommand } from "./sanitize/redactObfuscate";
import { sanitizeTextCommand } from "./sanitize/sanitizeText";
import { trimLinesCommand } from "./sanitize/trimLines";
import { truncateLinesCommand } from "./sanitize/truncateLines";
import { unicodeNormalizeCommand } from "./sanitize/unicodeNormalize";

export {
  cleanWhitespaceCommand,
  findReplaceCommand,
  redactObfuscateCommand,
  sanitizeTextCommand,
  trimLinesCommand,
  truncateLinesCommand,
  unicodeNormalizeCommand,
};

export const SANITIZE_COMMANDS: CommandDefinition[] = [
  trimLinesCommand,
  cleanWhitespaceCommand,
  sanitizeTextCommand,
  unicodeNormalizeCommand,
  truncateLinesCommand,
  redactObfuscateCommand,
  findReplaceCommand,
];
