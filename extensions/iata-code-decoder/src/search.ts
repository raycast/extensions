export interface Airport {
  id: string;
  iata: string;
  icao: string;
  name: string;
  city: string;
  country: string;
  countryCode: string;
  type: string;
  keywords: string;
}

export interface Airline {
  id: string;
  iata: string;
  icao: string;
  name: string;
  callsign: string;
  country: string;
  countryCode: string;
  website: string;
  defunct: boolean;
  sitelinks: number;
}

interface SearchIndex<T> {
  kind: "airport" | "airline";
  entries: IndexEntry<T>[];
}

interface IndexEntry<T> {
  item: T;
  iata: string;
  icao: string;
  name: string;
  /** Space-padded city for airports, callsign for airlines. */
  secondary: string;
  text: string;
  /** Lower sorts first among equally relevant matches. */
  priority: number;
}

// Letters that NFD does not decompose into a base letter plus a combining mark.
const FOLDED_LETTERS: Record<string, string> = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  ł: "l",
  đ: "d",
  ð: "d",
  ħ: "h",
  ı: "i",
  ŀ: "l",
  þ: "th",
};

function normalize(value: string, kind: SearchIndex<unknown>["kind"]): string {
  const marks = kind === "airport" ? /[\p{M}\p{Lm}]/gu : /\p{M}/gu;
  const letters = kind === "airport" ? /[ßæœøłđðħıŀþ]/g : /ß/g;
  return value
    .normalize("NFD")
    .replace(marks, "")
    .toLowerCase()
    .replace(letters, (letter) => FOLDED_LETTERS[letter])
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function airportStatus(airport: Airport): "Closed" | "Under Construction" | undefined {
  if (airport.type === "closed" || /\[closed\]/i.test(airport.name)) return "Closed";
  if (/\(under construction\)/i.test(airport.name)) return "Under Construction";
  return undefined;
}

function airportPriority(airport: Airport): number {
  if (airportStatus(airport)) return 3;
  if (airport.type === "large_airport") return 0;
  if (airport.type === "medium_airport") return 1;
  return 2;
}

export function createAirportIndex(airports: Airport[]): SearchIndex<Airport> {
  const entries = airports.map((item) => {
    const iata = normalize(item.iata, "airport");
    const icao = normalize(item.icao, "airport");
    const name = normalize(item.name, "airport");
    const city = normalize(item.city, "airport");
    const other = normalize(`${item.country} ${item.countryCode} ${item.keywords}`, "airport");

    return {
      item,
      iata,
      icao,
      name: ` ${name} `,
      secondary: ` ${city} `,
      priority: airportPriority(item),
      text: [iata, icao, name, city, other].filter(Boolean).join(" "),
    };
  });
  return { kind: "airport", entries };
}

export function createAirlineIndex(airlines: Airline[]): SearchIndex<Airline> {
  const entries = airlines.map((item) => {
    const iata = normalize(item.iata, "airline");
    const icao = normalize(item.icao, "airline");
    const name = normalize(item.name, "airline");
    const callsign = normalize(item.callsign, "airline");
    const other = normalize(`${item.country} ${item.countryCode}`, "airline");

    return {
      item,
      iata,
      icao,
      name,
      secondary: callsign,
      // Active before defunct, then better-known (more Wikipedia language editions) first.
      priority: (item.defunct ? 1_000_000 : 0) - item.sitelinks,
      text: [iata, icao, name, callsign, other].filter(Boolean).join(" "),
    };
  });
  return { kind: "airline", entries };
}

// "Kennedy" can appear anywhere in an airport name, but "East London" is not London.
function matchesAirport(entry: IndexEntry<unknown>, phrase: string): boolean {
  return entry.name.includes(phrase) || entry.secondary.startsWith(phrase);
}

export function search<T>({ kind, entries }: SearchIndex<T>, query: string): T[] {
  const normalized = normalize(query, kind);
  if (!normalized) return entries.map(({ item }) => item);

  const tokens = normalized.split(" ");
  const prefix = ` ${normalized}`;
  const whole = `${prefix} `;

  function rank(entry: IndexEntry<T>): number {
    if (entry.iata === normalized) return 0;
    if (entry.iata.startsWith(normalized)) return 1;
    if (entry.icao === normalized) return 2;

    if (kind === "airport") {
      if (matchesAirport(entry, whole)) return 3;
      if (matchesAirport(entry, prefix)) return 4;
      if (entry.secondary.includes(prefix)) return 5;
    } else {
      if (entry.name.startsWith(normalized)) return 3;
      if (entry.secondary === normalized) return 4;
      if (entry.name.includes(normalized)) return 5;
    }
    return 6;
  }

  return entries
    .filter(({ text }) => tokens.every((token) => text.includes(token)))
    .map((entry) => ({ entry, rank: rank(entry) }))
    .sort((a, b) => a.rank - b.rank || a.entry.priority - b.entry.priority || a.entry.iata.localeCompare(b.entry.iata))
    .map(({ entry }) => entry.item);
}
