import { CommandDefinition } from "../types";
import { affixLinesCommand } from "./format/affixLines";
import { alignToSeparatorCommand } from "./format/alignToSeparator";
import { commaizeNumbersCommand } from "./format/commaizeNumbers";
import { csvColumnsCommand } from "./format/csvColumns";
import { formatContentAsTableCommand } from "./format/formatContentAsTable";
import { linesToListCommand } from "./format/linesToList";
import { padEqualizeLinesCommand } from "./format/padEqualizeLines";
import { toggleQuotesBracketsCommand } from "./format/toggleQuotesBrackets";

export {
  affixLinesCommand,
  alignToSeparatorCommand,
  commaizeNumbersCommand,
  csvColumnsCommand,
  formatContentAsTableCommand,
  linesToListCommand,
  padEqualizeLinesCommand,
  toggleQuotesBracketsCommand,
};

export const FORMAT_COMMANDS: CommandDefinition[] = [
  commaizeNumbersCommand,
  formatContentAsTableCommand,
  toggleQuotesBracketsCommand,
  padEqualizeLinesCommand,
  affixLinesCommand,
  alignToSeparatorCommand,
  linesToListCommand,
  csvColumnsCommand,
];
