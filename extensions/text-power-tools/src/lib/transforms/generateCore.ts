import { randomInt, randomUUID } from "crypto";
import { MAX_RANDOM_STRING_LENGTH, normalizeCount } from "../params";
import { normalizeLocale } from "../text";
import { TransformSettings, joinLines, splitLinesPreserveEmpty } from "../types";

const HEX_LOWER = "0123456789abcdef";
const HEX_UPPER = "0123456789ABCDEF";

export const CHAR_TABLES = {
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  letters: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
  alphanumeric: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
  ascii: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!\"#$%&'()*+,-./:;<=>?@[]^_`{|}~",
  decimal: "0123456789",
} as const;

export const STANDARD_SEQUENCES = {
  lowercaseLetters: Array.from("abcdefghijklmnopqrstuvwxyz"),
  uppercaseLetters: Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ"),
  lowercaseGreek: [
    "α",
    "β",
    "γ",
    "δ",
    "ε",
    "ζ",
    "η",
    "θ",
    "ι",
    "κ",
    "λ",
    "μ",
    "ν",
    "ξ",
    "ο",
    "π",
    "ρ",
    "σ",
    "τ",
    "υ",
    "φ",
    "χ",
    "ψ",
    "ω",
  ],
  uppercaseGreek: [
    "Α",
    "Β",
    "Γ",
    "Δ",
    "Ε",
    "Ζ",
    "Η",
    "Θ",
    "Ι",
    "Κ",
    "Λ",
    "Μ",
    "Ν",
    "Ξ",
    "Ο",
    "Π",
    "Ρ",
    "Σ",
    "Τ",
    "Υ",
    "Φ",
    "Χ",
    "Ψ",
    "Ω",
  ],
  natoPhonetic: [
    "Alfa",
    "Bravo",
    "Charlie",
    "Delta",
    "Echo",
    "Foxtrot",
    "Golf",
    "Hotel",
    "India",
    "Juliett",
    "Kilo",
    "Lima",
    "Mike",
    "November",
    "Oscar",
    "Papa",
    "Quebec",
    "Romeo",
    "Sierra",
    "Tango",
    "Uniform",
    "Victor",
    "Whiskey",
    "X-ray",
    "Yankee",
    "Zulu",
  ],
} as const;

const FAKE_FIRST_NAMES: Record<string, string[]> = {
  en: [
    "James",
    "Mary",
    "Robert",
    "Patricia",
    "John",
    "Jennifer",
    "Michael",
    "Linda",
    "David",
    "Elizabeth",
    "William",
    "Barbara",
    "Richard",
    "Susan",
    "Joseph",
    "Jessica",
    "Thomas",
    "Sarah",
    "Charles",
    "Karen",
  ],
  de: [
    "Lukas",
    "Hannah",
    "Leon",
    "Mia",
    "Finn",
    "Emma",
    "Jonas",
    "Sofia",
    "Paul",
    "Emilia",
    "Noah",
    "Lina",
    "Elias",
    "Marie",
    "Felix",
    "Anna",
  ],
  fr: [
    "Gabriel",
    "Emma",
    "Raphaël",
    "Jade",
    "Léo",
    "Louise",
    "Louis",
    "Alice",
    "Lucas",
    "Chloé",
    "Adam",
    "Lina",
    "Arthur",
    "Léa",
    "Hugo",
    "Manon",
  ],
  es: [
    "Hugo",
    "Lucía",
    "Martín",
    "Sofía",
    "Lucas",
    "Martina",
    "Mateo",
    "María",
    "Leo",
    "Julia",
    "Daniel",
    "Paula",
    "Alejandro",
    "Valeria",
    "Pablo",
    "Emma",
  ],
  it: [
    "Leonardo",
    "Sofia",
    "Francesco",
    "Giulia",
    "Alessandro",
    "Aurora",
    "Lorenzo",
    "Alice",
    "Mattia",
    "Ginevra",
    "Andrea",
    "Emma",
    "Gabriele",
    "Giorgia",
  ],
  nl: [
    "Noah",
    "Emma",
    "Daan",
    "Julia",
    "Lucas",
    "Mila",
    "Levi",
    "Tess",
    "Sem",
    "Sophie",
    "Finn",
    "Zoë",
    "Milan",
    "Sara",
  ],
  ru: ["Александр", "София", "Максим", "Анна", "Михаил", "Мария", "Артём", "Алиса", "Иван", "Ева", "Дмитрий", "Полина"],
  ja: ["蓮", "陽菜", "蒼", "結衣", "樹", "葵", "悠真", "凛", "大和", "紬", "湊", "さくら"],
};

const FAKE_LAST_NAMES: Record<string, string[]> = {
  en: [
    "Smith",
    "Johnson",
    "Williams",
    "Brown",
    "Jones",
    "Garcia",
    "Miller",
    "Davis",
    "Rodriguez",
    "Martinez",
    "Hernandez",
    "Lopez",
    "Gonzalez",
    "Wilson",
    "Anderson",
    "Thomas",
    "Taylor",
    "Moore",
  ],
  de: [
    "Müller",
    "Schmidt",
    "Schneider",
    "Fischer",
    "Weber",
    "Meyer",
    "Wagner",
    "Becker",
    "Schulz",
    "Hoffmann",
    "Schäfer",
    "Koch",
    "Bauer",
    "Richter",
  ],
  fr: [
    "Martin",
    "Bernard",
    "Thomas",
    "Petit",
    "Robert",
    "Richard",
    "Durand",
    "Dubois",
    "Moreau",
    "Laurent",
    "Simon",
    "Michel",
    "Lefebvre",
    "Leroy",
  ],
  es: [
    "García",
    "Rodríguez",
    "González",
    "Fernández",
    "López",
    "Martínez",
    "Sánchez",
    "Pérez",
    "Gómez",
    "Martín",
    "Jiménez",
    "Ruiz",
    "Hernández",
    "Díaz",
  ],
  it: [
    "Rossi",
    "Russo",
    "Ferrari",
    "Esposito",
    "Bianchi",
    "Romano",
    "Colombo",
    "Ricci",
    "Marino",
    "Greco",
    "Bruno",
    "Gallo",
    "Conti",
    "De Luca",
  ],
  nl: [
    "de Jong",
    "Jansen",
    "de Vries",
    "van den Berg",
    "van Dijk",
    "Bakker",
    "Janssen",
    "Visser",
    "Smit",
    "Meijer",
    "de Boer",
    "Mulder",
  ],
  ru: ["Иванов", "Смирнов", "Кузнецов", "Попов", "Васильев", "Петров", "Соколов", "Михайлов", "Новиков", "Фёдоров"],
  ja: ["佐藤", "鈴木", "高橋", "田中", "伊藤", "渡辺", "山本", "中村", "小林", "加藤"],
};

export const FAKE_LOCALES = [
  { title: "English", value: "en" },
  { title: "German", value: "de" },
  { title: "French", value: "fr" },
  { title: "Spanish", value: "es" },
  { title: "Italian", value: "it" },
  { title: "Dutch", value: "nl" },
  { title: "Russian", value: "ru" },
  { title: "Japanese", value: "ja" },
];

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function generateFakeNames(kind: "firstName" | "lastName" | "fullName", locale: string, count: number): string {
  const n = normalizeCount(count);
  const firsts = FAKE_FIRST_NAMES[locale] ?? FAKE_FIRST_NAMES.en;
  const lasts = FAKE_LAST_NAMES[locale] ?? FAKE_LAST_NAMES.en;
  const items: string[] = [];
  for (let i = 0; i < n; i++) {
    if (kind === "firstName") {
      items.push(pickRandom(firsts));
    } else if (kind === "lastName") {
      items.push(pickRandom(lasts));
    } else {
      items.push(`${pickRandom(firsts)} ${pickRandom(lasts)}`);
    }
  }
  return joinLines(items);
}

export function generateRandomFromList(rawList: string, count: number): string {
  const items = rawList
    .split(",")
    .map((x) => x.trim())
    .filter((x) => x !== "");
  if (items.length === 0) {
    throw new Error("Please enter at least one comma-separated item.");
  }
  const n = normalizeCount(count);
  return joinLines(Array.from({ length: n }, () => pickRandom(items)));
}

export function generateRandomCharWords(table: string, minLength: number, maxLength: number, count: number): string {
  if (table.length === 0) {
    throw new Error("Character table cannot be empty.");
  }
  if (!Number.isInteger(minLength) || !Number.isInteger(maxLength) || minLength < 1) {
    throw new Error("Minimum and maximum length must be positive integers.");
  }
  if (maxLength < minLength) {
    throw new Error("Maximum length cannot be lower than minimum length.");
  }
  if (maxLength > MAX_RANDOM_STRING_LENGTH) {
    throw new Error(`Length cannot exceed ${MAX_RANDOM_STRING_LENGTH}.`);
  }
  const n = normalizeCount(count);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const len = maxLength === minLength ? minLength : randomInt(minLength, maxLength + 1);
    const word = Array.from({ length: len }, () => table[randomInt(0, table.length)]).join("");
    out.push(word);
  }
  return joinLines(out);
}

export function getHexCharTable(settings: TransformSettings): string {
  return settings.insertUppercaseHexNumbers ? HEX_UPPER : HEX_LOWER;
}

export type GuidFormat = "withDash" | "noDash";

export function generateGuids(format: GuidFormat, count: number): string {
  const n = normalizeCount(count);
  return joinLines(
    Array.from({ length: n }, () => {
      const id = randomUUID();
      return format === "noDash" ? id.replace(/-/g, "") : id;
    }),
  );
}

export function compressIpv6(parts: string[]): string {
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === "0") {
      if (curStart === -1) {
        curStart = i;
        curLen = 1;
      } else {
        curLen++;
      }
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  if (bestLen < 2) {
    return parts.join(":");
  }

  const head = parts.slice(0, bestStart).join(":");
  const tail = parts.slice(bestStart + bestLen).join(":");
  return `${head}::${tail}`;
}

export function generateRandomIps(type: "ipv4" | "ipv6", count: number): string {
  const n = normalizeCount(count);
  return joinLines(
    Array.from({ length: n }, () => {
      if (type === "ipv4") {
        return [1, 2, 3, 4].map(() => Math.floor(Math.random() * 256)).join(".");
      }
      const parts = Array.from({ length: 8 }, () => Math.floor(Math.random() * 0x10000).toString(16));
      return compressIpv6(parts);
    }),
  );
}

export function insertFact(
  what: "date" | "localDate" | "time" | "localTime" | "timestamp" | "localTimestamp" | "utcTimestamp" | "unixTimestamp",
  settings: TransformSettings,
): string {
  const locale = normalizeLocale(settings.customLocale);
  switch (what) {
    case "date":
      return new Date().toLocaleDateString("en-US");
    case "localDate":
      return new Date().toLocaleDateString(locale);
    case "time":
      return new Date().toLocaleTimeString("en-US");
    case "localTime":
      return new Date().toLocaleTimeString(locale);
    case "timestamp":
      return new Date().toLocaleString("en-US");
    case "localTimestamp":
      return new Date().toLocaleString(locale);
    case "utcTimestamp":
      return new Date().toISOString();
    case "unixTimestamp":
      return Math.floor(Date.now() / 1000).toString();
  }
}

export function insertLineNumbers(input: string, padWithZero: boolean): string {
  const lines = splitLinesPreserveEmpty(input);
  const padLen = lines.length.toString().length;
  return joinLines(
    lines.map((line, i) => {
      const num = (i + 1).toString();
      const prefix = padWithZero ? num.padStart(padLen, "0") : num;
      return `${prefix} ${line}`;
    }),
  );
}

export function getDayNames(locale: string | undefined, format: "long" | "short"): string[] {
  const formatter = new Intl.DateTimeFormat(normalizeLocale(locale), { weekday: format, timeZone: "UTC" });
  // 2024-01-01 is a Monday
  return Array.from({ length: 7 }, (_, i) => formatter.format(new Date(Date.UTC(2024, 0, 1 + i))));
}

export function getMonthNames(locale: string | undefined, format: "long" | "short"): string[] {
  const formatter = new Intl.DateTimeFormat(normalizeLocale(locale), { month: format, timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, i) => formatter.format(new Date(Date.UTC(2024, i, 1))));
}

export function repeatSequence(items: readonly string[], count: number): string {
  if (items.length === 0) {
    throw new Error("Sequence cannot be empty.");
  }
  const n = normalizeCount(count);
  return joinLines(Array.from({ length: n }, (_, i) => items[i % items.length]));
}

export function spreadPaste(
  input: string,
  clipboard: string,
  options: { repeat: boolean; skipEmpty: boolean },
): string {
  const targetLines = splitLinesPreserveEmpty(input);
  let normalizedClipboard = clipboard.replace(/\r\n/g, "\n");
  if (normalizedClipboard.endsWith("\n")) {
    normalizedClipboard = normalizedClipboard.slice(0, -1);
  }
  const rawClipLines = splitLinesPreserveEmpty(normalizedClipboard);
  const clipLines = options.skipEmpty ? rawClipLines.filter((l) => l !== "") : rawClipLines;
  if (clipLines.length === 0) {
    return input;
  }
  return joinLines(
    targetLines.map((line, i) => {
      if (!options.repeat && i >= clipLines.length) {
        return line;
      }
      return clipLines[i % clipLines.length];
    }),
  );
}
