import { decode as decodeEntities, decodeEntity, encode as encodeEntities } from "html-entities";
import { mapEachLinePreserveEol } from "./shared";

export type HtmlXmlEncodingType = "html" | "htmlNonAscii" | "htmlAllNamed" | "xml";

const ENTITY_TOKEN_REGEX = /&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g;

function encodeHtmlXmlRaw(text: string, type: HtmlXmlEncodingType): string {
  switch (type) {
    case "html":
      return encodeEntities(text, { level: "html5", mode: "specialChars" })
        .replace(/\r?\n/g, "&#10;")
        .replace(/\r/g, "&#13;");
    case "htmlNonAscii":
      return encodeEntities(text, { level: "html5", mode: "nonAsciiPrintable" })
        .replace(/\r?\n/g, "&#10;")
        .replace(/\r/g, "&#13;");
    case "htmlAllNamed":
      return encodeEntities(text, { level: "html5", mode: "extensive" })
        .replace(/\r?\n/g, "&#10;")
        .replace(/\r/g, "&#13;");
    case "xml":
      return encodeEntities(text, { level: "xml" }).replace(/\r?\n/g, "&#10;").replace(/\r/g, "&#13;");
  }
}

function isValidEntity(entity: string, type: HtmlXmlEncodingType): boolean {
  if (entity.startsWith("&#x") || entity.startsWith("&#X")) {
    const codePoint = Number.parseInt(entity.slice(3, -1), 16);
    return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff;
  }
  if (entity.startsWith("&#")) {
    const codePoint = Number.parseInt(entity.slice(2, -1), 10);
    return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff;
  }
  const level = type === "xml" ? "xml" : "html5";
  return decodeEntity(entity, { level }) !== entity;
}

function encodeHtmlXmlSingle(text: string, type: HtmlXmlEncodingType, preserveEntities: boolean): string {
  if (!preserveEntities) {
    return encodeHtmlXmlRaw(text, type);
  }
  let result = "";
  let lastIndex = 0;
  ENTITY_TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ENTITY_TOKEN_REGEX.exec(text)) !== null) {
    const entity = match[0];
    if (!isValidEntity(entity, type)) {
      continue;
    }
    if (match.index > lastIndex) {
      result += encodeHtmlXmlRaw(text.slice(lastIndex, match.index), type);
    }
    result += entity;
    lastIndex = match.index + entity.length;
  }
  if (lastIndex < text.length) {
    result += encodeHtmlXmlRaw(text.slice(lastIndex), type);
  }
  return result;
}

function decodeHtmlXmlSingle(text: string, type: HtmlXmlEncodingType): string {
  if (type === "xml") {
    return decodeEntities(text, { level: "xml" });
  }
  return decodeEntities(text, { level: "html5" });
}

export function transformHtmlXmlEntities(
  input: string,
  type: HtmlXmlEncodingType,
  direction: "encode" | "decode",
  onEachLine: boolean,
  preserveEntities = false,
): string {
  const fn =
    direction === "encode"
      ? (text: string) => encodeHtmlXmlSingle(text, type, preserveEntities)
      : (text: string) => decodeHtmlXmlSingle(text, type);
  if (!onEachLine) {
    return fn(input);
  }
  return mapEachLinePreserveEol(input, fn);
}
