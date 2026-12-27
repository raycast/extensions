import { randomInt } from "node:crypto";

const LETTERS_AND_DIGITS = [
  "abcdefghijklmnopqrstuvwxyz",
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "0123456789",
];
/** No quotes, backslash, backtick, $, | or spaces, so values survive shells and dotenv files. */
const SYMBOLS = "!#%&()*+,-./:;<=>?@[]^_{}~";

export type GeneratedKind = "password" | "token";

/** The same lengths and characters as Relic Desktop. */
export function generateValue(kind: GeneratedKind): string {
  const classes = kind === "password" ? [...LETTERS_AND_DIGITS, SYMBOLS] : LETTERS_AND_DIGITS;
  const length = kind === "password" ? 24 : 40;
  const alphabet = classes.join("");
  for (;;) {
    const value = Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join("");
    if (classes.every((set) => [...value].some((char) => set.includes(char)))) return value;
  }
}
