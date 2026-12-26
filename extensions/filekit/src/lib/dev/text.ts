import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { FileKitError } from "../errors";

export const TEXT_LIMIT = 50 * 1024 * 1024;

export type LineEnding = "lf" | "crlf" | "cr" | "mixed" | "none";
export type Encoding = "utf-8" | "utf-8-bom" | "utf-16le" | "utf-16be" | "ascii" | "latin-1 (guess)";

export interface TextStats {
  lines: number;
  words: number;
  characters: number;
  bytes: number;
  lineEnding: LineEnding;
  encoding: Encoding;
  trailingWhitespaceLines: number;
}

export function detectEncoding(buf: Buffer): Encoding {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return "utf-8-bom";
  if (buf[0] === 0xff && buf[1] === 0xfe) return "utf-16le";
  if (buf[0] === 0xfe && buf[1] === 0xff) return "utf-16be";
  let ascii = true;
  for (const b of buf) {
    if (b > 0x7f) {
      ascii = false;
      break;
    }
  }
  if (ascii) return "ascii";
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return "utf-8";
  } catch {
    return "latin-1 (guess)";
  }
}

export function detectLineEnding(text: string): LineEnding {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/(?<!\r)\n/g) ?? []).length;
  const cr = (text.match(/\r(?!\n)/g) ?? []).length;
  const kinds = [crlf, lf, cr].filter((n) => n > 0).length;
  if (kinds === 0) return "none";
  if (kinds > 1) return "mixed";
  return crlf ? "crlf" : lf ? "lf" : "cr";
}

export function decode(buf: Buffer, encoding: Encoding): string {
  switch (encoding) {
    case "utf-8-bom":
      return buf.subarray(3).toString("utf8");
    case "utf-16le":
      return buf.subarray(2).toString("utf16le");
    case "utf-16be": {
      const swapped = Buffer.from(buf.subarray(2));
      swapped.swap16();
      return swapped.toString("utf16le");
    }
    case "latin-1 (guess)":
      return new TextDecoder("windows-1252").decode(buf);
    default:
      return buf.toString("utf8");
  }
}

export function textStats(buf: Buffer): TextStats {
  const encoding = detectEncoding(buf);
  const text = decode(buf, encoding);
  const lines = text.length === 0 ? 0 : text.split(/\r\n|\r|\n/).length - (/(\r\n|\r|\n)$/.test(text) ? 1 : 0);
  return {
    lines,
    words: (text.match(/\S+/g) ?? []).length,
    characters: [...text].length,
    bytes: buf.length,
    lineEnding: detectLineEnding(text),
    encoding,
    trailingWhitespaceLines: (text.match(/[ \t]+(?=\r?\n|$)/g) ?? []).length,
  };
}

export async function readTextBuffer(path: string): Promise<Buffer> {
  if ((await stat(path)).size > TEXT_LIMIT)
    throw new FileKitError("too-large", `${basename(path)} is larger than 50 MB`);
  return readFile(path);
}

export type Transform =
  "to-lf" | "to-crlf" | "strip-bom" | "trim-trailing" | "to-utf8" | "tabs-to-spaces" | "ensure-final-newline";

export const TRANSFORM_LABELS: Record<Transform, string> = {
  "to-lf": "Convert Line Endings to LF",
  "to-crlf": "Convert Line Endings to CRLF",
  "strip-bom": "Remove Byte Order Mark",
  "trim-trailing": "Trim Trailing Whitespace",
  "to-utf8": "Convert to UTF-8",
  "tabs-to-spaces": "Convert Tabs to Spaces",
  "ensure-final-newline": "Ensure Final Newline",
};

/** Applies one transform and returns the new bytes (UTF-8, unless the transform keeps the original encoding). */
export function transformText(buf: Buffer, transform: Transform): Buffer {
  const encoding = detectEncoding(buf);
  const text = decode(buf, encoding);
  const keepBom = encoding === "utf-8-bom" && transform !== "strip-bom" && transform !== "to-utf8";
  let out: string;
  switch (transform) {
    case "to-lf":
      out = text.replace(/\r\n?/g, "\n");
      break;
    case "to-crlf":
      out = text.replace(/\r\n?|\n/g, "\r\n");
      break;
    case "trim-trailing":
      out = text.replace(/[ \t]+(?=\r?\n|\r|$)/g, "");
      break;
    case "tabs-to-spaces":
      out = text.replace(/\t/g, "  ");
      break;
    case "ensure-final-newline":
      out =
        text.length && !/(\r\n|\n|\r)$/.test(text)
          ? `${text}${detectLineEnding(text) === "crlf" ? "\r\n" : "\n"}`
          : text;
      break;
    default:
      out = text;
  }
  const body = Buffer.from(out, "utf8");
  return keepBom ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), body]) : body;
}

export function base64Encode(buf: Buffer, wrap = 0): string {
  const s = buf.toString("base64");
  return wrap > 0 ? (s.match(new RegExp(`.{1,${wrap}}`, "g")) ?? []).join("\n") : s;
}

/** Decodes standard or URL-safe Base64 (whitespace ignored). Throws on anything else. */
export function base64Decode(text: string): Buffer {
  const clean = text
    .replace(/\s+/g, "")
    .replace(/^data:[^,]*;base64,/, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1)
    throw new FileKitError("not-supported", "That isn't valid Base64");
  return Buffer.from(clean, "base64");
}

/** Splits text into parts of `linesPer` lines each. */
export function splitByLines(text: string, linesPer: number): string[] {
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  const parts: string[] = [];
  for (let i = 0; i < lines.length; i += linesPer) parts.push(`${lines.slice(i, i + linesPer).join("\n")}\n`);
  return parts;
}
