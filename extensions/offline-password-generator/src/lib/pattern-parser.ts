import { MAX_PATTERN_OUTPUT, MAX_TEMPLATE_SOURCE } from "./types";

export type PatternSlot =
  | { kind: "literal"; value: string }
  | { kind: "upper" }
  | { kind: "lower" }
  | { kind: "digit" }
  | { kind: "symbol" }
  | { kind: "alnum" };

export type ParsedPattern = {
  slots: readonly PatternSlot[];
  codePoints: number;
  utf16Units: number;
};

export type PatternParse = { ok: true; pattern: ParsedPattern } | { ok: false; message: string };

const PLACEHOLDERS = new Set(["A", "a", "9", "*", "#"]);

export function decodeCodePoints(input: string): string[] | null {
  const points: string[] = [];
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = input.charCodeAt(index + 1);
      if (Number.isNaN(next) || next < 0xdc00 || next > 0xdfff) {
        return null;
      }
      points.push(input.slice(index, index + 2));
      index += 1;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      return null;
    }
    points.push(input.charAt(index));
  }
  return points;
}

export function isDisallowedPatternCharacter(character: string): boolean {
  if (/\p{Cc}|\p{Cf}|\p{Cs}|\p{Co}|\p{Zl}|\p{Zp}/u.test(character)) {
    return true;
  }
  const codePoint = character.codePointAt(0);
  if (codePoint === undefined) {
    return true;
  }
  if ((codePoint & 0xffff) === 0xfffe || (codePoint & 0xffff) === 0xffff) {
    return true;
  }
  return codePoint >= 0xfdd0 && codePoint <= 0xfdef;
}

export function parsePatternTemplate(template: string): PatternParse {
  const points = decodeCodePoints(template);
  if (!points) {
    return { ok: false, message: "The template contains malformed Unicode." };
  }
  if (points.length === 0) {
    return { ok: false, message: "Enter a template." };
  }
  if (points.length > MAX_TEMPLATE_SOURCE) {
    return { ok: false, message: "Use at most 256 characters in the template." };
  }

  const slots: PatternSlot[] = [];
  let variables = 0;
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index] ?? "";
    if (point === "\\") {
      const escaped = points[index + 1];
      if (escaped === undefined) {
        return { ok: false, message: "The template ends with an incomplete escape." };
      }
      if (isDisallowedPatternCharacter(escaped)) {
        return { ok: false, message: "The template contains a character that cannot be used." };
      }
      slots.push({ kind: "literal", value: escaped });
      index += 1;
      continue;
    }
    if (isDisallowedPatternCharacter(point)) {
      return { ok: false, message: "The template contains a character that cannot be used." };
    }
    if (point === "A") {
      slots.push({ kind: "upper" });
    } else if (point === "a") {
      slots.push({ kind: "lower" });
    } else if (point === "9") {
      slots.push({ kind: "digit" });
    } else if (point === "*") {
      slots.push({ kind: "symbol" });
    } else if (point === "#") {
      slots.push({ kind: "alnum" });
    } else {
      slots.push({ kind: "literal", value: point });
    }
    if (PLACEHOLDERS.has(point)) {
      variables += 1;
    }
  }

  if (variables === 0) {
    return {
      ok: false,
      message: "Add at least one placeholder. A template of only fixed characters is not a password.",
    };
  }
  if (slots.length > MAX_PATTERN_OUTPUT) {
    return { ok: false, message: "The generated password can be at most 128 characters." };
  }
  const utf16Units = slots.reduce((sum, slot) => sum + (slot.kind === "literal" ? slot.value.length : 1), 0);
  return { ok: true, pattern: { slots, codePoints: slots.length, utf16Units } };
}
