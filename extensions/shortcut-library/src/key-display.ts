import type { Color } from "@raycast/api";

export type KeyDisplayMode = "plain" | "keycaps" | "grouped";
export type KeycapColor = "none" | "teal" | "blue" | "purple" | "pink" | "orange" | "green" | "yellow";

const KEYCAP_COLORS: Record<KeycapColor, string | undefined> = {
  none: undefined,
  teal: "#52cdbe",
  blue: "#7cc4fa",
  purple: "#b99cff",
  pink: "#f5a9c0",
  orange: "#ffb27a",
  green: "#9ee6b8",
  yellow: "#ffd28a",
};
const SECONDARY_TEXT = "raycast-secondary-text" as Color;

const MODIFIER_ORDER: Record<string, number> = {
  Hyper: 0,
  "⌃": 1,
  "⌥": 2,
  "⇧": 3,
  "⌘": 4,
  Keypad: 5,
};

const MODIFIER_ALIASES: Record<string, string> = {
  cmd: "⌘",
  command: "⌘",
  "⌘": "⌘",
  super: "⌘",
  meta: "⌘",
  ctrl: "⌃",
  control: "⌃",
  "⌃": "⌃",
  opt: "⌥",
  option: "⌥",
  alt: "⌥",
  "⌥": "⌥",
  shift: "⇧",
  "⇧": "⇧",
  hyper: "Hyper",
  keypad: "Keypad",
};

const MULTI_WORD_KEY_RE = /^(?:forward\s+delete|page\s+up|page\s+down|caps\s+lock)(?=$|[+\s])/i;
const MODIFIER_WORD_RE = /^(?:command|cmd|super|meta|control|ctrl|option|opt|alt|shift|hyper|keypad)(?=$|[+\s])/i;

interface KeyToken {
  value: string;
  modifier: boolean;
}

function normalizeModifier(value: string): string | undefined {
  return MODIFIER_ALIASES[value.trim().toLowerCase()];
}

function isModifier(value: string): boolean {
  return normalizeModifier(value) !== undefined;
}

function parseChordTokens(chord: string): KeyToken[] {
  let rest = chord.trim();
  const tokens: KeyToken[] = [];

  while (rest.length > 0) {
    if (/^\s/.test(rest)) {
      rest = rest.replace(/^\s+/, "");
      continue;
    }
    if (rest.startsWith("+")) {
      const remainder = rest.slice(1).trimStart();
      if (remainder.length === 0) {
        tokens.push({ value: "+", modifier: false });
        rest = "";
      } else {
        rest = remainder;
      }
      continue;
    }
    if (isModifier(rest[0])) {
      tokens.push({ value: normalizeModifier(rest[0])!, modifier: true });
      rest = rest.slice(1);
      continue;
    }
    const modifierWord = MODIFIER_WORD_RE.exec(rest);
    if (modifierWord) {
      tokens.push({ value: normalizeModifier(modifierWord[0])!, modifier: true });
      rest = rest.slice(modifierWord[0].length);
      continue;
    }
    const multiWordKey = MULTI_WORD_KEY_RE.exec(rest);
    if (multiWordKey) {
      tokens.push({ value: multiWordKey[0].replace(/\s+/g, " "), modifier: false });
      rest = rest.slice(multiWordKey[0].length);
      continue;
    }
    const key = /^[^\s+]+/.exec(rest);
    if (!key) {
      rest = rest.slice(1);
      continue;
    }
    tokens.push({ value: key[0], modifier: false });
    rest = rest.slice(key[0].length);
  }

  return tokens;
}

function normalizeChord(tokens: KeyToken[]): KeyToken[] {
  const modifiers = tokens
    .filter((token) => token.modifier)
    .filter((token, index, all) => all.findIndex((t) => t.value === token.value) === index)
    .sort((a, b) => (MODIFIER_ORDER[a.value] ?? 99) - (MODIFIER_ORDER[b.value] ?? 99));
  const keys = tokens.filter((token) => !token.modifier);
  return [...modifiers, ...keys];
}

function formatChord(tokens: KeyToken[]): string {
  if (tokens.length === 0) return "";
  const normalized = normalizeChord(tokens);
  if (normalized.some((token) => token.value.length > 1)) {
    return normalized.map((token) => token.value).join(" + ");
  }
  return normalized.map((token) => token.value).join("");
}

function parseAlternatives(keys: string): KeyToken[][][] {
  return keys
    .split(/\s+\/\s+/)
    .map((alternative) => alternative.trim())
    .filter(Boolean)
    .map((alternative) =>
      alternative
        .split(/,\s+/)
        .map((chord) => chord.trim())
        .filter(Boolean)
        .map((chord) => parseChordTokens(chord))
        .filter((tokens) => tokens.length > 0)
    )
    .filter((chords) => chords.length > 0);
}

export function formatKeys(keys: string): string {
  const alternatives = parseAlternatives(keys);
  if (alternatives.length === 0) return keys.trim();
  return alternatives.map((chords) => chords.map(formatChord).join(", ")).join(" / ");
}

export function keyAccessories(keys: string, mode: KeyDisplayMode, color: KeycapColor = "none") {
  if (mode === "plain") {
    return [{ text: { value: formatKeys(keys), color: SECONDARY_TEXT } }];
  }

  const alternatives = parseAlternatives(keys);
  if (alternatives.length === 0) {
    return [{ text: { value: keys.trim(), color: SECONDARY_TEXT } }];
  }

  const keyColor = color in KEYCAP_COLORS ? KEYCAP_COLORS[color] : KEYCAP_COLORS.none;
  const accessories: ({ tag: { value: string; color?: string } } | { text: { value: string; color: Color } })[] = [];
  const keyAccessory = (value: string) => ({ tag: keyColor ? { value, color: keyColor } : { value } });

  alternatives.forEach((chords, altIndex) => {
    if (altIndex > 0) {
      accessories.push({ text: { value: "/", color: SECONDARY_TEXT } });
    }
    chords.forEach((tokens, chordIndex) => {
      if (chordIndex > 0) {
        accessories.push({ text: { value: ",", color: SECONDARY_TEXT } });
      }
      const normalized = normalizeChord(tokens);
      if (mode === "grouped") {
        accessories.push(keyAccessory(normalized.map((token) => token.value).join(" ")));
      } else {
        for (const token of normalized) {
          accessories.push(keyAccessory(token.value));
        }
      }
    });
  });

  return accessories;
}
