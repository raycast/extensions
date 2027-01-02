import { joinLines, splitLinesPreserveEmpty } from "../../types";
import { mapEachLinePreserveEol, previewText } from "./shared";

export type JsonEscapeMode = "escape" | "unescape" | "linesToJsonStrings" | "jsonStringsToLines";

export function encodeJsonString(text: string): string {
  const jsonified = JSON.stringify(text);
  return jsonified.substring(1, jsonified.length - 1);
}

export function decodeJsonString(text: string): string {
  try {
    const parsed: unknown = JSON.parse(`"${text}"`);
    if (typeof parsed !== "string") {
      throw new Error("Not a valid JSON escaped string.");
    }
    return parsed;
  } catch {
    throw new Error(`Invalid JSON escaped text: "${previewText(text)}"`);
  }
}

export function transformJsonStringEncoding(
  input: string,
  direction: "encode" | "decode",
  onEachLine: boolean,
): string {
  const fn = direction === "encode" ? encodeJsonString : decodeJsonString;
  if (!onEachLine) {
    return fn(input);
  }
  return mapEachLinePreserveEol(input, fn);
}

export function linesToJsonStrings(input: string): string {
  if (input === "") {
    return "";
  }
  return mapEachLinePreserveEol(input, (line) => JSON.stringify(line));
}

export function jsonStringsToLines(input: string): string {
  if (input === "") {
    return "";
  }
  const eol = input.includes("\r\n") ? "\r\n" : "\n";
  let text = input.replace(/\r\n/g, "\n");
  const hadTrailingNewline = text.endsWith("\n");
  if (hadTrailingNewline) {
    text = text.slice(0, -1);
  }
  const lines = splitLinesPreserveEmpty(text);
  const decoded: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const line = lines[i];
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Line ${lineNumber}: Invalid JSON string literal (${message}).`);
    }
    if (typeof parsed !== "string") {
      throw new Error(`Line ${lineNumber}: Expected a JSON string literal.`);
    }
    decoded.push(parsed);
  }
  const transformed = joinLines(decoded);
  let out = eol === "\r\n" ? transformed.replace(/\n/g, eol) : transformed;
  if (hadTrailingNewline && out !== "") {
    out += eol;
  }
  return out;
}

export function transformJsonEscape(input: string, mode: JsonEscapeMode): string {
  switch (mode) {
    case "escape":
      return encodeJsonString(input);
    case "unescape":
      return decodeJsonString(input);
    case "linesToJsonStrings":
      return linesToJsonStrings(input);
    case "jsonStringsToLines":
      return jsonStringsToLines(input);
  }
}
