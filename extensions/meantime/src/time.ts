// The time core: read what was typed, find zones, work out the sun. No Raycast here,
// so it runs under `node --test`. Ported from Bandolier's core/clock.go and extended.
import { DateTime } from "luxon";

import { COORDS } from "./coords.ts";

// ---------- Zones ----------

export type Zone = {
  id: string; // IANA name, or "local"
  iana: string; // the real IANA name
  label: string; // what a person calls it
};

// Abbreviations people actually type. Each maps to one representative zone.
const ABBREVIATIONS: Record<string, string> = {
  utc: "UTC",
  gmt: "UTC",
  z: "UTC",
  zulu: "UTC",
  hst: "Pacific/Honolulu",
  akst: "America/Anchorage",
  akdt: "America/Anchorage",
  pt: "America/Los_Angeles",
  pst: "America/Los_Angeles",
  pdt: "America/Los_Angeles",
  mt: "America/Denver",
  mst: "America/Denver",
  mdt: "America/Denver",
  ct: "America/Chicago",
  cst: "America/Chicago",
  cdt: "America/Chicago",
  et: "America/New_York",
  est: "America/New_York",
  edt: "America/New_York",
  ast: "America/Halifax",
  brt: "America/Sao_Paulo",
  art: "America/Argentina/Buenos_Aires",
  wet: "Europe/Lisbon",
  bst: "Europe/London",
  ist: "Asia/Kolkata",
  irst: "Europe/Dublin",
  cet: "Europe/Paris",
  cest: "Europe/Paris",
  eet: "Europe/Athens",
  eest: "Europe/Athens",
  msk: "Europe/Moscow",
  gst: "Asia/Dubai",
  pkt: "Asia/Karachi",
  npt: "Asia/Kathmandu",
  ict: "Asia/Bangkok",
  wib: "Asia/Jakarta",
  sgt: "Asia/Singapore",
  hkt: "Asia/Hong_Kong",
  pht: "Asia/Manila",
  awst: "Australia/Perth",
  kst: "Asia/Seoul",
  jst: "Asia/Tokyo",
  acst: "Australia/Adelaide",
  aest: "Australia/Sydney",
  aedt: "Australia/Sydney",
  nzst: "Pacific/Auckland",
  nzdt: "Pacific/Auckland",
};

// Cities, countries and spoken names that aren't the name of their zone.
const CITIES: Record<string, string> = {
  pacific: "America/Los_Angeles",
  mountain: "America/Denver",
  central: "America/Chicago",
  eastern: "America/New_York",
  atlantic: "America/Halifax",
  alaska: "America/Anchorage",
  uk: "Europe/London",
  britain: "Europe/London",
  british: "Europe/London",
  england: "Europe/London",
  ireland: "Europe/Dublin",
  france: "Europe/Paris",
  germany: "Europe/Berlin",
  spain: "Europe/Madrid",
  italy: "Europe/Rome",
  netherlands: "Europe/Amsterdam",
  russia: "Europe/Moscow",
  korea: "Asia/Seoul",
  singapore: "Asia/Singapore",
  australia: "Australia/Sydney",
  "new zealand": "Pacific/Auckland",
  brazil: "America/Sao_Paulo",
  mexico: "America/Mexico_City",
  "mexico city": "America/Mexico_City",
  israel: "Asia/Jerusalem",
  uae: "Asia/Dubai",
  peru: "America/Lima",
  "san francisco": "America/Los_Angeles",
  sf: "America/Los_Angeles",
  seattle: "America/Los_Angeles",
  portland: "America/Los_Angeles",
  oakland: "America/Los_Angeles",
  vegas: "America/Los_Angeles",
  "las vegas": "America/Los_Angeles",
  "salt lake city": "America/Denver",
  dallas: "America/Chicago",
  austin: "America/Chicago",
  houston: "America/Chicago",
  atlanta: "America/New_York",
  boston: "America/New_York",
  miami: "America/New_York",
  nyc: "America/New_York",
  washington: "America/New_York",
  dc: "America/New_York",
  philadelphia: "America/New_York",
  montreal: "America/Toronto",
  rio: "America/Sao_Paulo",
  munich: "Europe/Berlin",
  frankfurt: "Europe/Berlin",
  barcelona: "Europe/Madrid",
  milan: "Europe/Rome",
  geneva: "Europe/Zurich",
  edinburgh: "Europe/London",
  manchester: "Europe/London",
  "tel aviv": "Asia/Jerusalem",
  mumbai: "Asia/Kolkata",
  bombay: "Asia/Kolkata",
  delhi: "Asia/Kolkata",
  "new delhi": "Asia/Kolkata",
  bangalore: "Asia/Kolkata",
  bengaluru: "Asia/Kolkata",
  chennai: "Asia/Kolkata",
  hyderabad: "Asia/Kolkata",
  india: "Asia/Kolkata",
  beijing: "Asia/Shanghai",
  shenzhen: "Asia/Shanghai",
  china: "Asia/Shanghai",
  osaka: "Asia/Tokyo",
  japan: "Asia/Tokyo",
  kyoto: "Asia/Tokyo",
  saigon: "Asia/Ho_Chi_Minh",
  hanoi: "Asia/Bangkok",
  canberra: "Australia/Sydney",
  wellington: "Pacific/Auckland",
  hawaii: "Pacific/Honolulu",
  lima: "America/Lima",
};

let ZONE_NAMES: string[] | undefined;
function zoneNames(): string[] {
  // The tz database's own modern names (Asia/Kolkata, Europe/Kyiv), not ICU's legacy
  // ones (Asia/Calcutta, Africa/Asmera), so every zone also has its coordinates.
  ZONE_NAMES ??= [...Object.keys(COORDS), "UTC"];
  return ZONE_NAMES;
}

export function localZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function cityOf(iana: string): string {
  if (iana === "UTC" || iana === "Etc/UTC") return "UTC";
  return iana.slice(iana.lastIndexOf("/") + 1).replaceAll("_", " ");
}

// An IANA name, an abbreviation (IST), a city ("new york", "bangalore") or "local".
export function findZone(name: string): Zone | undefined {
  const text = name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/ (standard |daylight |summer )?(time|time zone|timezone)$/, "")
    .trim();
  if (text === "") return undefined;
  // Fixed offsets: UTC-8, GMT+5:30, +0530, -08:00
  const fixed = text.match(/^(?:(utc|gmt) ?)?([+\-−])(\d{1,2})(?::?(\d{2}))?$/);
  if (fixed && (fixed[1] || fixed[4] !== undefined || fixed[3].length === 2)) {
    const hours = Number(fixed[3]);
    const minutes = Number(fixed[4] ?? 0);
    if (hours > 14 || minutes > 59) return undefined;
    if (hours === 0 && minutes === 0) return { id: "UTC", iana: "UTC", label: "UTC" };
    const sign = fixed[2] === "+" ? "+" : "-";
    const id = `UTC${sign}${hours}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""}`;
    return { id, iana: id, label: id.replace("-", "−") };
  }
  if (text === "local" || text === "here") {
    const iana = localZone();
    return { id: "local", iana, label: "Local" };
  }
  const iana =
    ABBREVIATIONS[text] ??
    CITIES[text] ??
    zoneNames().find((zone) => zone.toLowerCase() === text) ??
    zoneNames().find((zone) => cityOf(zone).toLowerCase() === text);
  if (!iana) return undefined;
  const real = iana === "Etc/UTC" ? "UTC" : iana;
  // Typed as an abbreviation (IST): keep it in the label, "Kolkata (IST)".
  const abbreviation = ABBREVIATIONS[text] && real !== "UTC" ? ` (${text.toUpperCase()})` : "";
  return { id: real, iana: real, label: cityOf(real) + abbreviation };
}

// "UTC−8", "UTC+5:30", "UTC" at a given moment.
export function offsetLabel(moment: DateTime): string {
  const minutes = moment.offset;
  if (minutes === 0) return "UTC";
  const sign = minutes < 0 ? "−" : "+";
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const rest = abs % 60;
  return `UTC${sign}${hours}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
}

// ---------- The sun ----------

// Sunrise and sunset in minutes after local midnight, for the zone's day containing
// `moment`. NOAA's sunrise equation; undefined during polar day or night. Zones with
// no coordinates (UTC) get no band.
export function sunHours(iana: string, moment: DateTime): { rise: number; set: number } | "day" | "night" | undefined {
  const coords = COORDS[iana];
  if (!coords) return undefined;
  const [lat, lon] = coords;
  const local = moment.setZone(iana);
  const rad = Math.PI / 180;
  const n = local.ordinal;
  const gamma = ((2 * Math.PI) / 365) * (n - 1);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const cosHa = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosHa < -1) return "day";
  if (cosHa > 1) return "night";
  const ha = Math.acos(cosHa) / rad;
  const toLocal = (utcMinutes: number) => {
    const m = utcMinutes + local.offset;
    return ((m % 1440) + 1440) % 1440;
  };
  return { rise: toLocal(720 - 4 * (lon + ha) - eqTime), set: toLocal(720 - 4 * (lon - ha) - eqTime) };
}

export function isDaytime(iana: string, moment: DateTime): boolean {
  const sun = sunHours(iana, moment);
  const local = moment.setZone(iana);
  const minutes = local.hour * 60 + local.minute;
  if (sun === "day") return true;
  if (sun === "night") return false;
  const { rise, set } = sun ?? { rise: 6 * 60, set: 18 * 60 };
  return rise < set ? minutes >= rise && minutes < set : minutes >= rise || minutes < set;
}

// ---------- Saying it ----------

export function timeText(moment: DateTime, iana: string, clock24: boolean): string {
  return moment.setZone(iana).toFormat(clock24 ? "HH:mm" : "h:mm a");
}

export function dayText(moment: DateTime, iana: string): string {
  return moment.setZone(iana).toFormat("ccc, LLL d");
}

// Every zone on its own line, for pasting into a message:
// "3:00 PM Tue, Nov 24 · Los Angeles (UTC−8)". Names are the place, never "Local",
// since the person reading it isn't here.
export function zonesText(zones: { iana: string; name: string }[], moment: DateTime, clock24: boolean): string {
  return zones
    .map(
      (z) =>
        `${timeText(moment, z.iana, clock24)} ${dayText(moment, z.iana)} · ${z.name} (${offsetLabel(moment.setZone(z.iana))})`,
    )
    .join("\n");
}

// -1, 0 or +1 (or more): how many calendar days this zone is from local.
export function dayDiff(moment: DateTime, iana: string, home: string): number {
  // Compare calendar dates, not instants: Tokyo's Wednesday is a day after LA's Tuesday.
  const date = (zone: string) => {
    const local = moment.setZone(zone);
    return DateTime.utc(local.year, local.month, local.day);
  };
  return Math.round(date(iana).diff(date(home), "days").days);
}

export function formats(moment: DateTime, iana: string, now: DateTime = DateTime.utc()) {
  const there = moment.setZone(iana);
  return {
    iso: there.toISO({ suppressMilliseconds: true }) ?? "",
    isoUtc: moment.toUTC().toISO({ suppressMilliseconds: true }) ?? "",
    epoch: String(Math.floor(moment.toSeconds())),
    epochMs: String(moment.toMillis()),
    rfc: there.toRFC2822() ?? "",
    relative: Math.abs(moment.diff(now, "seconds").seconds) < 60 ? "Now" : (moment.toRelative({ base: now }) ?? ""),
    day: `${there.toFormat("cccc, LLLL d, yyyy")} · Week ${there.weekNumber} · Day ${there.ordinal}`,
  };
}

// West to east: by offset at this moment, then by name.
export function westToEast<T extends { iana: string; label: string }>(zones: T[], moment: DateTime): T[] {
  return [...zones].sort(
    (a, b) => moment.setZone(a.iana).offset - moment.setZone(b.iana).offset || a.label.localeCompare(b.label),
  );
}

// Every zone a picker can offer, with the words that should find it (abbreviations,
// cities and spoken names that map to it).
export function allZones(): { iana: string; label: string; keywords: string[] }[] {
  const words = new Map<string, string[]>();
  for (const [word, iana] of [...Object.entries(ABBREVIATIONS), ...Object.entries(CITIES)]) {
    const list = words.get(iana) ?? [];
    list.push(word);
    words.set(iana, list);
  }
  return zoneNames()
    .filter((iana) => iana !== "Etc/UTC")
    .map((iana) => ({ iana, label: cityOf(iana), keywords: [iana, ...iana.split("/"), ...(words.get(iana) ?? [])] }));
}

// "Sunrise 6:43 AM · Sunset 4:46 PM" for the zone's day, or a plain note at the poles.
export function sunText(iana: string, moment: DateTime, clock24: boolean): string | undefined {
  const sun = sunHours(iana, moment);
  if (sun === "day") return "The sun doesn't set today";
  if (sun === "night") return "The sun doesn't rise today";
  if (!sun) return undefined;
  const at = (minutes: number) =>
    moment
      .setZone(iana)
      .startOf("day")
      .plus({ minutes: Math.round(minutes) })
      .toFormat(clock24 ? "HH:mm" : "h:mm a");
  return `Sunrise ${at(sun.rise)} · Sunset ${at(sun.set)}`;
}
