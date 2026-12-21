/** CityBikes can send an offset and a "Z" together ("2026-12-15T11:36:14+00:00Z"). `Date` does not accept that. */
export function parseTimestamp(raw: string | null | undefined): Date | undefined {
  if (!raw) return undefined;
  const date = new Date(raw.trim().replace(/([+-]\d{2}:?\d{2})Z$/i, "$1"));
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** "just now", "4 min ago", "3 h ago", "2 d ago". */
export function formatAge(date: Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** Catalan, Spanish and French words that stay in lower case inside a name. */
const PARTICLES = new Set([
  "de",
  "del",
  "dels",
  "la",
  "les",
  "el",
  "els",
  "i",
  "y",
  "las",
  "los",
  "en",
  "a",
  "al",
  "du",
]);

const STREET_ABBREVIATIONS: Record<string, string> = { PL: "Pl.", AV: "Av.", PG: "Pg.", PTGE: "Ptge.", RDA: "Rda." };

const ROMAN_NUMERAL = /^[IVX]{2,}$/;

/** Upper case, but a few lower-case letters are allowed: some feeds write "MARíTIM" with a lower-case accent. */
function isUpperCase(name: string): boolean {
  const upper = (name.match(/\p{Lu}/gu) ?? []).length;
  const lower = (name.match(/\p{Ll}/gu) ?? []).length;
  return upper > 0 && lower <= upper / 10;
}

function capitalize(word: string): string {
  return word.charAt(0) + word.slice(1).toLowerCase();
}

function toTitleCase(name: string): string {
  const spaced = name.replace(/(\p{Lu}{2}\.)(?=\p{Lu}{2})/gu, "$1 ");
  return spaced.replace(/\p{L}[\p{L}\p{M}·]*\.?/gu, (match, offset: number) => {
    const word = match.replace(/\.$/, "");
    const dot = match.slice(word.length);
    const before = spaced.slice(0, offset);
    const after = spaced.slice(offset + match.length);
    // "C/ DE BONAVISTA" is one part: the slash belongs to the street type.
    const startsPart = before === "" || (/[-/(|]\s*$/.test(before) && !/(^|[^\p{L}])C\/\s*$/u.test(before));

    const abbreviation = STREET_ABBREVIATIONS[word];
    if (startsPart && abbreviation && /^\s+\p{L}/u.test(after)) return abbreviation;
    if (ROMAN_NUMERAL.test(word)) return match;
    // "L'EXPOSICIÓ" and "D'ARAGÓ": the article stays in lower case, unless it starts the name.
    if (/^[DL]$/.test(word) && /^['’]/.test(after)) return startsPart ? word : word.toLowerCase();
    // "DUN'S" and "CAN'T": a short ending after the apostrophe of a word stays in lower case. "SANT'AMBROGIO" does not.
    if (word.length <= 2 && /\p{L}{2,}['’]$/u.test(before)) return word.toLowerCase() + dot;
    // A particle joins two words. At the end of a part, "I" is a number ("Puerto I"), not "i" (and).
    const endsPart = /^\s*($|[,)/-])/.test(after);
    if (!startsPart && !endsPart && !dot && PARTICLES.has(word.toLowerCase())) return word.toLowerCase();
    return capitalize(word) + dot;
  });
}

function cleanSpacing(name: string): string {
  return name
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+,/g, ",")
    .replace(/(\p{L}),(?=\S)/gu, "$1, ")
    .replace(/(^|[\s-])C\s?\/\s?(?=\p{L})/giu, "$1C/ ");
}

/**
 * Cleans the spaces of all station names. Title case applies only when most names of the network are in
 * upper case (Bicing). In other networks an upper-case name is probably an acronym, so it stays as it is.
 */
export function formatStationNames(names: string[]): string[] {
  const upperCaseCount = names.filter(isUpperCase).length;
  const isUpperCaseNetwork = upperCaseCount > names.length / 2;
  return names.map((name) => {
    const clean = cleanSpacing(name);
    return isUpperCaseNetwork && isUpperCase(clean) ? toTitleCase(clean) : clean;
  });
}
