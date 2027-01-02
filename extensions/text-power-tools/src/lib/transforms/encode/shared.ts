import { joinLines, splitLinesPreserveEmpty } from "../../types";

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function previewText(text: string): string {
  return text.length > 20 ? `${text.substring(0, 20)}...` : text;
}

export function mapEachLinePreserveEol(input: string, fn: (line: string) => string): string {
  const eol = input.includes("\r\n") ? "\r\n" : "\n";
  let text = input.replace(/\r\n/g, "\n");
  const hadTrailingNewline = text.endsWith("\n");
  if (hadTrailingNewline) {
    text = text.slice(0, -1);
  }
  const transformed = joinLines(splitLinesPreserveEmpty(text).map(fn));
  let out = eol === "\r\n" ? transformed.replace(/\n/g, eol) : transformed;
  if (hadTrailingNewline && out !== "") {
    out += eol;
  }
  return out;
}

export function decodeBase64Strict(text: string, allowBase64Url = true): string {
  let normalized = text.replace(/\s+/g, "");
  if (normalized.length === 0) {
    return "";
  }
  if (allowBase64Url) {
    normalized = normalized.replace(/-/g, "+").replace(/_/g, "/");
  }
  const isValidBase64 =
    normalized.length % 4 !== 1 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(normalized) &&
    (!normalized.includes("=") || normalized.length % 4 === 0);
  if (!isValidBase64) {
    throw new Error(`Invalid Base64 input: "${previewText(text)}"`);
  }
  if (!normalized.includes("=") && normalized.length % 4 !== 0) {
    normalized = normalized.padEnd(normalized.length + (4 - (normalized.length % 4)), "=");
  }
  return Buffer.from(normalized, "base64").toString("utf8");
}
