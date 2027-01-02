import { normalizeCount } from "../params";
import { joinLines } from "../types";

export { insertFact } from "./generate/dateTime";
export {
  compressIpv6,
  generateGuids,
  generateIds,
  generateRandomIps,
  type GuidFormat,
  type IdType,
} from "./generate/ids";
export { insertLineNumbers } from "./generate/lineNumbers";
export { generateRandomFromList } from "./generate/randomFromList";
export { CHAR_TABLES, generateRandomCharWords, getHexCharTable } from "./generate/randomString";
export { STANDARD_SEQUENCES, getDayNames, getMonthNames, repeatSequence } from "./generate/sequences";
export { spreadPaste } from "./spreadPaste";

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
