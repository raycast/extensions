import { mapEachLinePreserveEol } from "./shared";

export type AstralFormat = "surrogate" | "codePoint";

function encodeUnicodeSingle(text: string, astralFormat: AstralFormat): string {
  let result = "";
  if (astralFormat === "codePoint") {
    for (const ch of text) {
      const codePoint = ch.codePointAt(0)!;
      if (codePoint > 0xffff) {
        result += `\\u{${codePoint.toString(16).toUpperCase()}}`;
      } else {
        result += `\\u${codePoint.toString(16).padStart(4, "0")}`;
      }
    }
    return result;
  }
  for (let i = 0; i < text.length; i++) {
    const hex = "000" + text[i].charCodeAt(0).toString(16);
    result += "\\u" + hex.substring(hex.length - 4);
  }
  return result;
}

function decodeUnicodeSingle(text: string): string {
  return text.replace(/\\u(?:\{([0-9a-fA-F]+)\}|([0-9a-fA-F]{4}))/g, (match, braced?: string, fixed?: string) => {
    if (braced !== undefined) {
      const codePoint = Number.parseInt(braced, 16);
      if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
        throw new Error(`Invalid Unicode code point escape: "${match}"`);
      }
      return String.fromCodePoint(codePoint);
    }
    return String.fromCharCode(Number.parseInt(fixed!, 16));
  });
}

export function transformUnicodeEscapes(
  input: string,
  direction: "encode" | "decode",
  onEachLine: boolean,
  astralFormat: AstralFormat = "surrogate",
): string {
  const fn = direction === "encode" ? (text: string) => encodeUnicodeSingle(text, astralFormat) : decodeUnicodeSingle;
  if (!onEachLine) {
    return fn(input);
  }
  return mapEachLinePreserveEol(input, fn);
}
