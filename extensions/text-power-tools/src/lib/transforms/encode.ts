import { transformBase64 } from "./encode/base64";
import { transformHtmlXmlEntities, type HtmlXmlEncodingType } from "./encode/htmlXml";
import { transformJsonStringEncoding } from "./encode/jsonEscape";
import { transformUnicodeEscapes } from "./encode/unicode";
import { transformUrlEncoding, type UrlEncodingType } from "./encode/url";

export { transformBase64 } from "./encode/base64";
export { hashText, type HashAlgorithm, type HashMode, type HashOutputFormat } from "./encode/hash";
export { transformHtmlXmlEntities, type HtmlXmlEncodingType } from "./encode/htmlXml";
export {
  decodeJsonString,
  encodeJsonString,
  jsonStringsToLines,
  linesToJsonStrings,
  transformJsonEscape,
  transformJsonStringEncoding,
  type JsonEscapeMode,
} from "./encode/jsonEscape";
export { decodeJwt, decodeJwtWithStatus, encodeJwt, transformJwt, type JwtDirection } from "./encode/jwt";
export { escapeQuotes, type QuoteType } from "./encode/quotes";
export { transformUnicodeEscapes, type AstralFormat } from "./encode/unicode";
export { transformUrlEncoding, type UrlEncodingType } from "./encode/url";

export type EncodingType = UrlEncodingType | HtmlXmlEncodingType | "json" | "unicodeEscape" | "base64";

export function modifyEncoding(
  input: string,
  type: EncodingType,
  direction: "encode" | "decode",
  onEachLine: boolean,
): string {
  switch (type) {
    case "base64":
      return transformBase64(input, direction, onEachLine);
    case "url":
    case "urlFull":
    case "urlPathAndQuery":
    case "formUrlEncoded":
      return transformUrlEncoding(input, type, direction, onEachLine);
    case "html":
    case "htmlNonAscii":
    case "htmlAllNamed":
    case "xml":
      return transformHtmlXmlEntities(input, type, direction, onEachLine);
    case "json":
      return transformJsonStringEncoding(input, direction, onEachLine);
    case "unicodeEscape":
      return transformUnicodeEscapes(input, direction, onEachLine);
  }
}
