import { CommandDefinition } from "../types";
import { generateIdsCommand } from "./generate/generateIds";
import { generateRandomFromListCommand } from "./generate/generateRandomFromList";
import { generateRandomNumberCommand } from "./generate/generateRandomNumber";
import { generateRandomStringCommand } from "./generate/generateRandomString";
import { insertDateTimeCommand } from "./generate/insertDateTime";
import { insertLineNumbersCommand } from "./generate/insertLineNumbers";
import { insertNumberSequenceCommand } from "./generate/insertNumberSequence";
import { insertSequenceCommand } from "./generate/insertSequence";

export {
  generateIdsCommand,
  generateRandomFromListCommand,
  generateRandomNumberCommand,
  generateRandomStringCommand,
  insertDateTimeCommand,
  insertLineNumbersCommand,
  insertNumberSequenceCommand,
  insertSequenceCommand,
};

export const GENERATE_COMMANDS: CommandDefinition[] = [
  insertLineNumbersCommand,
  insertNumberSequenceCommand,
  insertSequenceCommand,
  insertDateTimeCommand,
  generateIdsCommand,
  generateRandomNumberCommand,
  generateRandomStringCommand,
  generateRandomFromListCommand,
];
