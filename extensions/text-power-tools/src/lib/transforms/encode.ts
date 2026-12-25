import { decode as decodeEntities, encode as encodeEntities } from "html-entities";
import { joinLines, splitLinesPreserveEmpty } from "../types";

export type EncodingType =
  "url" | "html" | "htmlNonAscii" | "htmlAllNamed" | "xml" | "json" | "unicodeEscape" | "base64";

function encodeSingle(text: string, type: EncodingType): string {
  switch (type) {
    case "url":
      return encodeURIComponent(text);
    case "html":
      return encodeEntities(text, { level: "html5", mode: "specialChars" }).replace(/\n/g, "&#10;");
    case "htmlNonAscii":
      return encodeEntities(text, { level: "html5", mode: "nonAsciiPrintable" }).replace(/\n/g, "&#10;");
    case "htmlAllNamed":
      return encodeEntities(text, { level: "html5", mode: "extensive" }).replace(/\n/g, "&#10;");
    case "xml":
      return encodeEntities(text, { level: "xml" }).replace(/\n/g, "&#10;");
    case "json": {
      const jsonified = JSON.stringify(text);
      return jsonified.substring(1, jsonified.length - 1);
    }
    case "unicodeEscape": {
      let result = "";
      for (let i = 0; i < text.length; i++) {
        const hex = "000" + text[i].charCodeAt(0).toString(16);
        result += "\\u" + hex.substring(hex.length - 4);
      }
      return result;
    }
    case "base64":
      return Buffer.from(text, "utf8").toString("base64");
  }
}

function decodeSingle(text: string, type: EncodingType): string {
  switch (type) {
    case "url":
      return decodeURIComponent(text);
    case "html":
    case "htmlNonAscii":
    case "htmlAllNamed":
      return decodeEntities(text, { level: "html5" });
    case "xml":
      return decodeEntities(text, { level: "xml" });
    case "json": {
      try {
        const parsed: unknown = JSON.parse(`"${text}"`);
        if (typeof parsed !== "string") {
          throw new Error("Not a valid JSON escaped string.");
        }
        return parsed;
      } catch {
        const preview = text.length > 20 ? `${text.substring(0, 20)}...` : text;
        throw new Error(`Invalid JSON escaped text: "${preview}"`);
      }
    }
    case "unicodeEscape": {
      const sourceJsonString = JSON.stringify(text).replace(/\\\\(u[0-9a-fA-F]{4})/g, "\\$1");
      return JSON.parse(sourceJsonString) as string;
    }
    case "base64":
      return Buffer.from(text, "base64").toString("utf8");
  }
}

export function modifyEncoding(
  input: string,
  type: EncodingType,
  direction: "encode" | "decode",
  onEachLine: boolean,
): string {
  const fn = direction === "encode" ? encodeSingle : decodeSingle;
  if (!onEachLine) {
    return fn(input, type);
  }
  return joinLines(splitLinesPreserveEmpty(input).map((line) => fn(line, type)));
}
