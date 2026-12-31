import { characterName } from "./character-names";

/** Qualifiers that only describe the character's case or category, not its identity. */
const DROPPED_WORDS = new Set(["LATIN", "SMALL", "CAPITAL", "LETTER", "VULGAR", "FRACTION"]);

/** Words that describe how the character looks and should stay in front of its name. */
const PREFIX_WORDS = new Set([
  "GREEK",
  "CYRILLIC",
  "HEBREW",
  "ARABIC",
  "COPTIC",
  "ARMENIAN",
  "GEORGIAN",
  "MODIFIER",
  "SUPERSCRIPT",
  "SUBSCRIPT",
  "COMBINING",
]);

function shortenPart(part: string): string {
  const prefixes: string[] = [];
  const words: string[] = [];
  const tokens = part.split(" ");

  const addPrefix = (prefix: string) => {
    if (!prefixes.includes(prefix)) {
      prefixes.push(prefix);
    }
  };

  for (let index = 0; index < tokens.length; index++) {
    const word = tokens[index];
    if (word === "SMALL" && tokens[index + 1] === "CAPITAL") {
      addPrefix("small capital");
      index++;
      continue;
    }
    if (DROPPED_WORDS.has(word)) {
      continue;
    }
    if (PREFIX_WORDS.has(word)) {
      addPrefix(word.toLowerCase());
      continue;
    }
    words.push(word);
  }

  let text = words.join(" ").toLowerCase();
  if (/\bCAPITAL\b/.test(part) && !/\bSMALL\b/.test(part)) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return prefixes.length > 0 ? `${prefixes.join(" ")} ${text}` : text;
}

/** Display names are computed on demand; cache them because every tile asks for one. */
const cache = new Map<string, string>();

export function characterDisplayName(char: string): string {
  const cached = cache.get(char);
  if (cached !== undefined) {
    return cached;
  }

  const officialName = characterName(char);
  let displayName: string;
  if (/^U\+[0-9A-F]{4,6}(?: U\+[0-9A-F]{4,6})*$/.test(officialName)) {
    displayName = officialName;
  } else {
    const isLowercase = /\bSMALL\b/.test(officialName);
    displayName = officialName
      .split(" + ")
      .map(shortenPart)
      .map((part, index) => {
        if (index > 0) {
          return part;
        }
        const firstWord = part.split(" ")[0];
        const startsWithPrefix = firstWord === "small" || PREFIX_WORDS.has(firstWord.toUpperCase());
        return isLowercase && !startsWithPrefix ? part : part.charAt(0).toUpperCase() + part.slice(1);
      })
      .join(" + ");
  }

  cache.set(char, displayName);
  return displayName;
}
