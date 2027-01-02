import { CommandDefinition } from "../types";
import { base64Command } from "./encode/base64";
import { escapeQuotesCommand } from "./encode/escapeQuotes";
import { hashTextCommand } from "./encode/hashText";
import { htmlXmlEntitiesCommand } from "./encode/htmlXmlEntities";
import { jsonEscapeCommand } from "./encode/jsonEscape";
import { jwtCommand } from "./encode/jwt";
import { parseUrlCommand } from "./encode/parseUrl";
import { unicodeEscapesCommand } from "./encode/unicodeEscapes";
import { urlEncodeDecodeCommand } from "./encode/urlEncodeDecode";

export {
  base64Command,
  escapeQuotesCommand,
  hashTextCommand,
  htmlXmlEntitiesCommand,
  jsonEscapeCommand,
  jwtCommand,
  parseUrlCommand,
  unicodeEscapesCommand,
  urlEncodeDecodeCommand,
};

export const ENCODE_COMMANDS: CommandDefinition[] = [
  base64Command,
  urlEncodeDecodeCommand,
  htmlXmlEntitiesCommand,
  jwtCommand,
  jsonEscapeCommand,
  escapeQuotesCommand,
  unicodeEscapesCommand,
  hashTextCommand,
  parseUrlCommand,
];
