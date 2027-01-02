import { CommandDefinition } from "../types";
import { adjustNumbersCommand } from "./convert/adjustNumbers";
import { convertColorCommand } from "./convert/convertColor";
import { convertDataTypesCommand } from "./convert/convertDataTypes";
import { convertDateTimeCommand } from "./convert/convertDateTime";
import { convertEncodingCommand } from "./convert/convertEncoding";
import { convertIndentationCommand } from "./convert/convertIndentation";
import { convertLineEndingsCommand } from "./convert/convertLineEndings";
import { convertNumberBaseCommand } from "./convert/convertNumberBase";
import { convertScientificCommand } from "./convert/convertScientific";
import { humanizeCommand } from "./convert/humanize";
import { jsonTransformCommand } from "./convert/jsonTransform";
import { markdownToolsCommand } from "./convert/markdownTools";
import { relativeTimeCommand } from "./convert/relativeTime";
import { roundFloatsCommand } from "./convert/roundFloats";

export {
  adjustNumbersCommand,
  convertColorCommand,
  convertDataTypesCommand,
  convertDateTimeCommand,
  convertEncodingCommand,
  convertIndentationCommand,
  convertLineEndingsCommand,
  convertNumberBaseCommand,
  convertScientificCommand,
  humanizeCommand,
  jsonTransformCommand,
  markdownToolsCommand,
  relativeTimeCommand,
  roundFloatsCommand,
};

export const CONVERT_COMMANDS: CommandDefinition[] = [
  convertNumberBaseCommand,
  adjustNumbersCommand,
  roundFloatsCommand,
  convertScientificCommand,
  convertDateTimeCommand,
  convertColorCommand,
  convertIndentationCommand,
  convertLineEndingsCommand,
  convertEncodingCommand,
  humanizeCommand,
  relativeTimeCommand,
  jsonTransformCommand,
  markdownToolsCommand,
  convertDataTypesCommand,
];
