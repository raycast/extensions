import { CommandDefinition } from "../types";
import { changeCaseCommand } from "./case/changeCase";
import { convertCaseToCaseCommand } from "./case/convertCaseToCase";
import { repeatTextCommand } from "./case/repeatText";
import { reverseTextCommand } from "./case/reverseText";
import { separateWordsCommand } from "./case/separateWords";
import { slugifyCommand } from "./case/slugify";

export {
  changeCaseCommand,
  convertCaseToCaseCommand,
  repeatTextCommand,
  reverseTextCommand,
  separateWordsCommand,
  slugifyCommand,
};

export const CASE_COMMANDS: CommandDefinition[] = [
  changeCaseCommand,
  convertCaseToCaseCommand,
  slugifyCommand,
  separateWordsCommand,
  reverseTextCommand,
  repeatTextCommand,
];
