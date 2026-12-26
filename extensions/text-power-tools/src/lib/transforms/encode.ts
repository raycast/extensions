import { decode as decodeEntities, encode as encodeEntities } from "html-entities";
import { joinLines, splitLinesPreserveEmpty } from "../types";

export type EncodingType =
  "url" | "html" | "htmlNonAscii" | "htmlAllNamed" | "xml" | "json" | "unicodeEscape" | "base64";

function encodeSingle(text: string, type: EncodingType): string {
  switch (type) {
    case "url":
      return encodeURIComponent(text);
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
    case "unicodeEscape":
      return text.replace(/\\u([0-9a-fA-F]{4})/g, (_match, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      );
    case "base64": {
      const normalized = text.replace(/\s+/g, "");
      if (normalized.length === 0) {
        return "";
      }
      const isValidBase64 =
        normalized.length % 4 !== 1 &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(normalized) &&
        (!normalized.includes("=") || normalized.length % 4 === 0);
      if (!isValidBase64) {
        const preview = text.length > 20 ? `${text.substring(0, 20)}...` : text;
        throw new Error(`Invalid Base64 input: "${preview}"`);
      }
      return Buffer.from(normalized, "base64").toString("utf8");
    }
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
  const eol = input.includes("\r\n") ? "\r\n" : "\n";
  let text = input.replace(/\r\n/g, "\n");
  const hadTrailingNewline = text.endsWith("\n");
  if (hadTrailingNewline) {
    text = text.slice(0, -1);
  }
  const transformed = joinLines(splitLinesPreserveEmpty(text).map((line) => fn(line, type)));
  let out = eol === "\r\n" ? transformed.replace(/\n/g, eol) : transformed;
  if (hadTrailingNewline && out !== "") {
    out += eol;
  }
  return out;
}
