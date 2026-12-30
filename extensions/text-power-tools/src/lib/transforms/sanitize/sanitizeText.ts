import { decode as decodeHtmlEntities } from "html-entities";
import stripAnsi from "strip-ansi";

const LATIN_REPLACEMENTS: Record<string, string> = {
  ł: "l",
  Ł: "L",
  đ: "d",
  Đ: "D",
  ø: "o",
  Ø: "O",
  ß: "ss",
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  Œ: "OE",
};

export type SanitizeTextMode =
  "htmlTags" | "ansi" | "control" | "ansiAndControl" | "invisible" | "nonAscii" | "diacritics";

export interface InvisibleSanitizeOptions {
  removeZwsp?: boolean;
  removeBom?: boolean;
  preserveZwnj?: boolean;
  preserveEmojiZwj?: boolean;
}

const CONTROL_CHAR_ALIASES: Record<string, { char: string; label: string }> = {
  nul: { char: "\u0000", label: "nul" },
  null: { char: "\u0000", label: "nul" },
  "\\0": { char: "\u0000", label: "nul" },
  bel: { char: "\u0007", label: "bel" },
  bell: { char: "\u0007", label: "bel" },
  bs: { char: "\u0008", label: "bs" },
  backspace: { char: "\u0008", label: "bs" },
  tab: { char: "\t", label: "tab" },
  ht: { char: "\t", label: "tab" },
  "\\t": { char: "\t", label: "tab" },
  newline: { char: "\n", label: "newline" },
  lf: { char: "\n", label: "newline" },
  nl: { char: "\n", label: "newline" },
  "\\n": { char: "\n", label: "newline" },
  vt: { char: "\u000b", label: "vt" },
  verticaltab: { char: "\u000b", label: "vt" },
  "\\v": { char: "\u000b", label: "vt" },
  ff: { char: "\u000c", label: "ff" },
  formfeed: { char: "\u000c", label: "ff" },
  "\\f": { char: "\u000c", label: "ff" },
  cr: { char: "\r", label: "cr" },
  return: { char: "\r", label: "cr" },
  carriage: { char: "\r", label: "cr" },
  carriagereturn: { char: "\r", label: "cr" },
  "\\r": { char: "\r", label: "cr" },
  esc: { char: "\u001b", label: "esc" },
  escape: { char: "\u001b", label: "esc" },
  del: { char: "\u007f", label: "del" },
  delete: { char: "\u007f", label: "del" },
};

export function parseAllowedControlChars(raw?: string): { chars: Set<string>; labels: string[] } {
  if (raw === undefined) {
    return { chars: new Set(["\t", "\n", "\r"]), labels: ["tab", "newline", "cr"] };
  }

  const chars = new Set<string>();
  const labels: string[] = [];
  const seenLabels = new Set<string>();
  const tokens = raw
    .split(/[,\s]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  for (const token of tokens) {
    if (token === "none") {
      chars.clear();
      labels.length = 0;
      seenLabels.clear();
      continue;
    }
    const alias = CONTROL_CHAR_ALIASES[token];
    if (alias) {
      chars.add(alias.char);
      if (!seenLabels.has(alias.label)) {
        seenLabels.add(alias.label);
        labels.push(alias.label);
      }
      continue;
    }
    const hexMatch = /^(?:u\+|0x)([0-9a-f]{1,4})$/.exec(token);
    if (hexMatch) {
      const code = Number.parseInt(hexMatch[1], 16);
      if (code <= 0x1f || code === 0x7f) {
        chars.add(String.fromCharCode(code));
        const label = `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
        if (!seenLabels.has(label)) {
          seenLabels.add(label);
          labels.push(label);
        }
      }
    }
  }

  return { chars, labels };
}

export function removeControlCharacters(input: string, allowedControl?: string): string {
  const { chars: allowed } = parseAllowedControlChars(allowedControl);
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\u0000-\u001f\u007f]/g, (ch) => (allowed.has(ch) ? ch : ""));
}

export function removeAnsiEscapeCodes(input: string): string {
  return stripAnsi(input);
}

export function stripHtmlTags(input: string): string {
  const withoutNonContent = input
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  const withoutTags = withoutNonContent.replace(
    /<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?\s*\/?>|<!DOCTYPE[^>]*>/gi,
    "",
  );
  return decodeHtmlEntities(withoutTags);
}

export function removeNonAscii(input: string): string {
  return input.replace(/[^\x20-\x7e\t\n\r]/g, "");
}

export function removeDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[łŁđĐøØßæÆœŒ]/g, (ch) => LATIN_REPLACEMENTS[ch] ?? ch);
}

export function removeInvisibleCharacters(input: string, options: InvisibleSanitizeOptions = {}): string {
  const removeZwsp = options.removeZwsp === true;
  const removeBom = options.removeBom === true;
  const preserveZwnj = options.preserveZwnj !== false;
  const preserveEmojiZwj = options.preserveEmojiZwj !== false;

  let out = input;
  if (removeZwsp) {
    out = out.replace(/\u200B/g, "");
  }
  if (removeBom) {
    out = out.replace(/\uFEFF/g, "");
  }
  if (!preserveZwnj) {
    out = out.replace(/\u200C/g, "");
  }
  if (!preserveEmojiZwj) {
    out = out.replace(/\u200D/g, "");
  }
  return out;
}

function applySelectiveInvisibleCleanup(input: string, options?: InvisibleSanitizeOptions): string {
  if (!options) {
    return input;
  }
  return removeInvisibleCharacters(input, {
    removeZwsp: options.removeZwsp,
    removeBom: options.removeBom,
    preserveZwnj: true,
    preserveEmojiZwj: true,
  });
}

export function sanitizeText(
  input: string,
  mode: SanitizeTextMode,
  allowedControl?: string,
  invisibleOptions?: InvisibleSanitizeOptions,
): string {
  switch (mode) {
    case "htmlTags":
      return stripHtmlTags(input);
    case "ansi":
      return removeAnsiEscapeCodes(input);
    case "control":
      return applySelectiveInvisibleCleanup(removeControlCharacters(input, allowedControl), invisibleOptions);
    case "ansiAndControl":
      return applySelectiveInvisibleCleanup(
        removeControlCharacters(removeAnsiEscapeCodes(input), allowedControl),
        invisibleOptions,
      );
    case "invisible":
      return removeInvisibleCharacters(input, invisibleOptions);
    case "nonAscii":
      return removeNonAscii(input);
    case "diacritics":
      return removeDiacritics(input);
  }
}
