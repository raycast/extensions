// World clock: the cities to choose from, and what the time is there. Pure.

export type City = { name: string; zone: string };
export type Place = City & { region: string };

const places = (region: string, list: [name: string, zone: string][]): Place[] =>
  list.map(([name, zone]) => ({ name, zone, region }));

/** Cities people look for that have no time zone of their own name, and newer spellings of some that do. */
const EXTRA: Place[] = [
  ...places("United States", [
    ["San Francisco", "America/Los_Angeles"],
    ["Seattle", "America/Los_Angeles"],
    ["San Diego", "America/Los_Angeles"],
    ["Las Vegas", "America/Los_Angeles"],
    ["Portland", "America/Los_Angeles"],
    ["Salt Lake City", "America/Denver"],
    ["Austin", "America/Chicago"],
    ["Dallas", "America/Chicago"],
    ["Houston", "America/Chicago"],
    ["Minneapolis", "America/Chicago"],
    ["Atlanta", "America/New_York"],
    ["Boston", "America/New_York"],
    ["Miami", "America/New_York"],
    ["Philadelphia", "America/New_York"],
    ["Washington, D.C.", "America/New_York"],
  ]),
  ...places("Canada", [
    ["Calgary", "America/Edmonton"],
    ["Montreal", "America/Toronto"],
    ["Ottawa", "America/Toronto"],
  ]),
  ...places("Brazil", [
    ["Rio de Janeiro", "America/Sao_Paulo"],
    ["São Paulo", "America/Sao_Paulo"],
  ]),
  ...places("Europe", [
    ["Barcelona", "Europe/Madrid"],
    ["Edinburgh", "Europe/London"],
    ["Frankfurt", "Europe/Berlin"],
    ["Geneva", "Europe/Zurich"],
    ["Hamburg", "Europe/Berlin"],
    ["Kyiv", "Europe/Kiev"],
    ["Manchester", "Europe/London"],
    ["Milan", "Europe/Rome"],
    ["Munich", "Europe/Berlin"],
  ]),
  ...places("India", [
    ["Bengaluru", "Asia/Kolkata"],
    ["Chennai", "Asia/Kolkata"],
    ["Delhi", "Asia/Kolkata"],
    ["Hyderabad", "Asia/Kolkata"],
    ["Kolkata", "Asia/Kolkata"],
    ["Mumbai", "Asia/Kolkata"],
    ["Pune", "Asia/Kolkata"],
  ]),
  ...places("Asia", [
    ["Abu Dhabi", "Asia/Dubai"],
    ["Beijing", "Asia/Shanghai"],
    ["Guangzhou", "Asia/Shanghai"],
    ["Hanoi", "Asia/Bangkok"],
    ["Ho Chi Minh City", "Asia/Saigon"],
    ["Islamabad", "Asia/Karachi"],
    ["Kathmandu", "Asia/Katmandu"],
    ["Osaka", "Asia/Tokyo"],
    ["Shenzhen", "Asia/Shanghai"],
    ["Tel Aviv", "Asia/Jerusalem"],
    ["Yangon", "Asia/Rangoon"],
  ]),
  ...places("Africa", [["Cape Town", "Africa/Johannesburg"]]),
  ...places("Pacific", [
    ["Canberra", "Australia/Sydney"],
    ["Wellington", "Pacific/Auckland"],
  ]),
  ...places("Universal time", [["UTC", "UTC"]]),
];
/** Older names that many people still type. */
const FORMER: Record<string, string> = {
  Bengaluru: "bangalore",
  Chennai: "madras",
  "Ho Chi Minh City": "saigon",
  Kathmandu: "katmandu",
  Kolkata: "calcutta",
  Kyiv: "kiev",
  Mumbai: "bombay",
  Yangon: "rangoon",
};
/** Shown before anything is typed. */
const COMMON = "San Francisco,New York,London,Berlin,Dubai,Mumbai,Singapore,Beijing,Tokyo,Sydney,UTC".split(",");
/** Old spellings, listed above under their new names. */
const OLD = /\/(Calcutta|Kiev|Saigon|Katmandu|Rangoon|Sao_Paulo)$/;

let all: Place[] | undefined;
export function allPlaces(): Place[] {
  if (all) return all;
  let zones: string[] = [];
  try {
    zones = Intl.supportedValuesOf("timeZone");
  } catch {
    // The list above still covers most of the world.
  }
  const named = new Set(EXTRA.map((p) => p.name));
  const found = zones
    .filter(
      (z) =>
        /^(Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific)\//.test(z) && !OLD.test(z),
    )
    .map((zone): Place => {
      const [region, ...rest] = zone.split("/");
      return { name: rest[rest.length - 1].replace(/_/g, " "), zone, region };
    })
    .filter((p) => !named.has(p.name));
  all = [...EXTRA, ...found].sort((a, b) => a.name.localeCompare(b.name, "en"));
  return all;
}

/** Without accents, so that "sao" finds "São". */
const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const MOST = 40;
/** Names that start with what was typed come before ones that only contain it. */
export function findPlaces(search: string): Place[] {
  const q = plain(search.trim());
  const list = allPlaces();
  if (!q) return COMMON.flatMap((name) => list.find((p) => p.name === name) ?? []);
  const rank = (p: Place) => {
    const name = plain(p.name);
    if (name.startsWith(q) || FORMER[p.name]?.startsWith(q)) return 0;
    if (name.includes(` ${q}`)) return 1;
    return name.includes(q) || plain(p.region).startsWith(q) || plain(p.zone).replace(/_/g, " ").includes(q) ? 2 : 3;
  };
  return [0, 1, 2].flatMap((r) => list.filter((p) => rank(p) === r)).slice(0, MOST);
}

const formats = new Map<string, Intl.DateTimeFormat>();
/** Making one is slow, and every row needs the same few each minute. */
function format(zone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${zone} ${JSON.stringify(options)}`;
  const known = formats.get(key);
  if (known) return known;
  const made = new Intl.DateTimeFormat("en-US", { ...options, timeZone: zone });
  formats.set(key, made);
  return made;
}

export function isZone(zone: string): boolean {
  try {
    format(zone, {});
    return true;
  } catch {
    return false;
  }
}

/** What a clock on the wall there shows, as if it were UTC, in whole minutes. */
function wall(zone: string, at: number): number {
  const parts = format(zone, {
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute")) / 60_000;
}

const DAY = 24 * 60;
export type ClockFormat = "12" | "24";
export type ClockTime = {
  /** "5:30 PM" or "17:30". */
  time: string;
  weekday: string;
  /** 0 to 23. */
  hour: number;
  /** Compared with `home`, in minutes. */
  ahead: number;
  /** "Yesterday" or "Tomorrow", seen from `home`. Nothing on the same day. */
  day?: string;
};

export function clockTime(zone: string, home: string, at: number, style: ClockFormat): ClockTime {
  const there = wall(zone, at);
  const here = wall(home, at);
  const days = Math.floor(there / DAY) - Math.floor(here / DAY);
  return {
    time: format(zone, {
      hour: style === "24" ? "2-digit" : "numeric",
      minute: "2-digit",
      hourCycle: style === "24" ? "h23" : "h12",
    })
      .format(at)
      // Newer engines put a narrow space before "PM".
      .replace(/\u202f/g, " "),
    weekday: format(zone, { weekday: "long" }).format(at),
    hour: Math.floor((there % DAY) / 60),
    ahead: there - here,
    day: days === 0 ? undefined : days > 0 ? "Tomorrow" : "Yesterday",
  };
}

/** "5h 30m ahead", or "Same time". */
export function aheadText(minutes: number): string {
  if (!minutes) return "Same time";
  const m = Math.abs(minutes);
  const parts = [Math.floor(m / 60) && `${Math.floor(m / 60)}h`, m % 60 && `${m % 60}m`].filter(Boolean);
  return `${parts.join(" ")} ${minutes > 0 ? "ahead" : "behind"}`;
}

export const isDay = (hour: number) => hour >= 6 && hour < 18;

/** Reads the saved list. A zone this system does not know is left out, so it can never stop the screen. */
export function parseCities(json: string | undefined): City[] {
  let data: unknown;
  try {
    data = JSON.parse(json ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: City[] = [];
  for (const raw of data) {
    const { name, zone } = (raw ?? {}) as Record<string, unknown>;
    if (typeof name !== "string" || !name.trim() || typeof zone !== "string" || !isZone(zone)) continue;
    if (!out.some((c) => c.name === name)) out.push({ name, zone });
  }
  return out;
}

/** The list with the city at `from` moved by `step`. */
export function moved<T>(list: T[], from: number, step: number): T[] {
  const to = from + step;
  if (to < 0 || to >= list.length) return list;
  const out = [...list];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}
