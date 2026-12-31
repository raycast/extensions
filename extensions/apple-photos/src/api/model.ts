import { extname, parse } from "path";

/** Where an item was taken. */
export type Location = { latitude: number; longitude: number };

/** A visible item of the Photos library, as the grid shows it. */
export type Asset = {
  /** `ZASSET.ZUUID`, the first part of Photos' own id. */
  uuid: string;
  /** Photos' id for the item, as AppleScript and PhotoKit name it. */
  id: string;
  filename: string;
  date: Date;
  kind: "photo" | "video";
  screenshot: boolean;
  live: boolean;
  favorite: boolean;
  /** The item has edits in Photos, so its original is not what Photos shows. */
  edited: boolean;
  /** When it was last edited, in Photos' own clock: a new edit, a new value. */
  editedAt?: number;
  /** Uniform type of the original file, such as `public.heic`. */
  uti: string;
  /** Seconds, for a video. */
  duration: number;
  location?: Location;
  /** The original's path inside the library's `originals` folder, when Photos records it. */
  originalFile?: string;
};

/** What Show Details adds to an item, read when it opens. */
export type Details = {
  width: number;
  height: number;
  fileSize?: number;
  camera?: string;
  lens?: string;
  exposure: Exposure;
  place?: string;
  people: string[];
  albums: string[];
  title?: string;
  caption?: string;
};

export type Exposure = { iso?: number; aperture?: number; shutter?: number; focalLength?: number };

/** What an item is, as Show Details names it. */
export type AssetKind = "Video" | "Screenshot" | "Live Photo" | "Photo";

/** What an item is: a video, a screenshot, a Live Photo or a photo, the first that applies. */
export function assetKind(asset: Pick<Asset, "kind" | "screenshot" | "live">): AssetKind {
  if (asset.kind === "video") return "Video";
  if (asset.screenshot) return "Screenshot";
  return asset.live ? "Live Photo" : "Photo";
}

/** Whether an item has text to read: a photo or a screenshot; a video's frames are not read. */
export const readsText = (asset: Pick<Asset, "kind">) => asset.kind === "photo";

/** A whole number, at least `least`; `least` for anything that isn't a number. */
export const whole = (value: number, least: number) => Math.max(least, Math.floor(value) || least);

/** For a promise whose failure the view shows another way, or not at all. */
export const ignore = () => undefined;

/** A location from Photos' coordinates, which are -180 when the item has none. */
export function locationOf(latitude: number | null, longitude: number | null): Location | undefined {
  if (latitude === null || longitude === null) return undefined;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || (latitude === 0 && longitude === 0)) return undefined;
  return { latitude, longitude };
}

/** Coordinates as Show Details gives them when Photos names no place: `44.0678, 12.5695`. */
export const formatCoordinates = ({ latitude, longitude }: Location) =>
  `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;

/** Apple Maps at the item's location, with a pin named `label`. */
export function mapsUrl(location: Location, label?: string): string {
  const ll = `${location.latitude},${location.longitude}`;
  return `https://maps.apple.com/?${new URLSearchParams({ ll, q: label ?? ll })}`;
}

/** The camera as Photos names it: the model, after the make unless the model already says it. */
export function cameraName(make?: string | null, model?: string | null): string | undefined {
  const m = model?.trim();
  const k = make?.trim();
  if (!m) return k || undefined;
  return k && !m.toLowerCase().startsWith(k.toLowerCase()) ? `${k} ${m}` : m;
}

/** The lens without the camera model it often opens with (`iPhone 16 Pro back camera 6.765mm f/1.78`): the Camera row already shows it. */
export function lensName(lens?: string | null, model?: string | null): string | undefined {
  const l = lens?.trim();
  const m = model?.trim();
  if (!l) return undefined;
  if (!m || !l.toLowerCase().startsWith(`${m.toLowerCase()} `)) return l;
  const rest = l.slice(m.length).trim();
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

const oneDecimal = (locale?: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

export type ExposurePart = { part: keyof Exposure; text: string };

/** `ISO 80`, `ƒ/1.8`, `1/120 s`, `6.9 mm`: what is known of the exposure, in the order cameras show it. */
export function exposureParts(exposure: Exposure, locale?: string): ExposurePart[] {
  const number = oneDecimal(locale);
  const { iso, aperture, shutter, focalLength } = exposure;
  const parts: (ExposurePart | undefined)[] = [
    iso ? { part: "iso", text: `ISO ${Math.round(iso)}` } : undefined,
    aperture ? { part: "aperture", text: `ƒ/${number.format(aperture)}` } : undefined,
    shutter ? { part: "shutter", text: formatShutter(shutter, locale) } : undefined,
    focalLength ? { part: "focalLength", text: `${number.format(focalLength)} mm` } : undefined,
  ];
  return parts.filter((part): part is ExposurePart => part !== undefined);
}

/** A shutter speed as a camera shows it: `1/120 s` while short, `0.8 s` or `2 s` from 0.3 s up. */
export function formatShutter(seconds: number, locale?: string): string {
  if (seconds >= 0.3) return `${oneDecimal(locale).format(seconds)} s`;
  return `1/${Math.round(1 / seconds)} s`;
}

/** A file size as Finder shows it, in decimal units. */
export function formatBytes(bytes: number, locale?: string): string {
  const [unit, size] =
    bytes >= 1e9 ? ["gigabyte", bytes / 1e9] : bytes >= 1e6 ? ["megabyte", bytes / 1e6] : ["kilobyte", bytes / 1e3];
  return new Intl.NumberFormat(locale, { style: "unit", unit, maximumFractionDigits: 1 }).format(size);
}

/** `4032 × 3024 (12.2 MP)`; the megapixels only for a photo. */
export function formatDimensions(width: number, height: number, kind: Asset["kind"], locale?: string): string {
  const size = `${width} × ${height}`;
  if (kind === "video") return size;
  return `${size} (${oneDecimal(locale).format((width * height) / 1e6)} MP)`;
}

/** The dropdown's first filters: everything, one kind, the favorites. */
export const LIBRARY_FILTERS = [
  { value: "all", title: "All Items" },
  { value: "photos", title: "Photos" },
  { value: "videos", title: "Videos" },
  { value: "favorites", title: "Favorites" },
] as const;

/** Photos' Media Types. */
export const MEDIA_TYPE_FILTERS = [
  { value: "live", title: "Live Photos" },
  { value: "portraits", title: "Portraits" },
  { value: "selfies", title: "Selfies" },
  { value: "panoramas", title: "Panoramas" },
  { value: "slomo", title: "Slo-mo" },
  { value: "timelapse", title: "Time-lapse" },
  { value: "screenshots", title: "Screenshots" },
] as const;

export const MEDIA_FILTERS = [...LIBRARY_FILTERS, ...MEDIA_TYPE_FILTERS];

export type MediaFilter = (typeof MEDIA_FILTERS)[number]["value"];

/** What the dropdown narrows to: a media filter, one of the user's albums, or a person they named. */
export type Filter = { type: "media"; media: MediaFilter } | { type: "album" | "person"; id: number };

/** An album or a person in the dropdown, by its row in the library. */
export type Choice = { id: number; title: string };

export type Choices = { albums: Choice[]; people: Choice[] };

/** Everything: no filter. */
export const ALL_ITEMS: Filter = { type: "media", media: "all" };

/** A filter as the dropdown's value: `favorites`, `album:12`, `person:3`. */
export const filterValue = (filter: Filter) => (filter.type === "media" ? filter.media : `${filter.type}:${filter.id}`);

/**
 * A dropdown value read back as a filter. An album's or a person's id goes into SQL, so it must be
 * a plain row number, and once `choices` are read one the library still has; anything else shows
 * everything.
 */
export function parseFilter(value: string, choices?: Choices): Filter {
  const media = MEDIA_FILTERS.find((filter) => filter.value === value);
  if (media) return { type: "media", media: media.value };
  const match = /^(album|person):([1-9][0-9]{0,14})$/.exec(value);
  if (!match) return ALL_ITEMS;
  const filter = { type: match[1] as "album" | "person", id: Number(match[2]) };
  const known = choices?.[filter.type === "album" ? "albums" : "people"];
  return !known || known.some((choice) => choice.id === filter.id) ? filter : ALL_ITEMS;
}

/** Albums and people in the order of the user's language, numbers by value ("Trip 2" before "Trip 10"). */
export function sortChoices<T extends Choice>(choices: T[], locale?: string): T[] {
  const collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  return [...choices].sort((a, b) => collator.compare(a.title, b.title));
}

const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;

export const isUuid = (value: string) => UUID.test(value);

/** What Photos' ids add to a UUID: an item's, an album's. */
const MEDIA_ITEM_SUFFIX = "/L0/001";
const ALBUM_SUFFIX = "/L0/040";

/** Photos' id for an item from its UUID. */
export const photosId = (uuid: string) => `${uuid}${MEDIA_ITEM_SUFFIX}`;

/** Photos' id for one of the user's albums from its UUID. */
export function albumId(uuid: string): string {
  if (!isUuid(uuid)) throw new Error("Not a Photos album");
  return `${uuid}${ALBUM_SUFFIX}`;
}

/** The UUID in an item's id, its own or Photos' (`<UUID>/L0/001`), in any case; undefined for anything else. */
export function itemUuid(id: string): string | undefined {
  const text = id.trim().toUpperCase();
  const uuid = text.endsWith(MEDIA_ITEM_SUFFIX) ? text.slice(0, -MEDIA_ITEM_SUFFIX.length) : text;
  return isUuid(uuid) ? uuid : undefined;
}

/** Photos' id for an item, `<UUID>/L0/001`, and nothing else. */
export const isMediaItemId = (value: string) =>
  value.endsWith(MEDIA_ITEM_SUFFIX) && isUuid(value.slice(0, -MEDIA_ITEM_SUFFIX.length));

/** An album's name as Photos gets it, trimmed; the one check that it has one. */
export function albumName(name: string): string {
  const error = albumNameError(name);
  if (error) throw new Error(error);
  return name.trim();
}

/** Why a name can't be an album's, for a form's validation; undefined when it can. */
export const albumNameError = (name: string | undefined) => (name?.trim() ? undefined : "The album needs a name");

/** The UUIDs a pattern's first group finds in a script's answer, uppercase, each once and in the order given. */
function uuidsIn(output: string, pattern: RegExp): string[] {
  const found = new Set<string>();
  for (const match of output.matchAll(pattern)) {
    const uuid = match[1].toUpperCase();
    if (isUuid(uuid)) found.add(uuid);
  }
  return [...found];
}

/**
 * The UUIDs in what `search for` returns, a list Photos prints as
 * `media item id <UUID>/L0/001, media item id …`, each once and in the order given.
 */
export const parseMediaItemIds = (output: string) => uuidsIn(output, /media item id "?([0-9A-Fa-f-]{36})\/L0\/\d{3}/g);

/** The UUIDs of the albums a script's answer names by Photos' id, `<UUID>/L0/040`, each once and in order. */
export const parseAlbumIds = (output: string) => uuidsIn(output, /(?:^|[^0-9A-Fa-f-])([0-9A-Fa-f-]{36})\/L0\/040/g);

/** Image types that paste well as they are; anything else is copied as Photos' rendered JPEG. */
const PASTEABLE_ORIGINALS = new Set(["public.png", "public.jpeg", "com.compuserve.gif"]);

/**
 * Whether to copy the original file rather than the version Photos renders: only for an unedited
 * video or an unedited PNG, JPEG or GIF. A HEIC, which many apps can't paste, and any edited item
 * are copied as Photos renders them, edits included.
 */
export function copiesOriginal(asset: Pick<Asset, "kind" | "edited" | "uti">): boolean {
  if (asset.edited) return false;
  return asset.kind === "video" || PASTEABLE_ORIGINALS.has(asset.uti);
}

/** Originals Photos' Export would only make worse: a PNG's lossless pixels, a GIF's animation. */
const KEPT_ORIGINALS = new Set(["public.png", "com.compuserve.gif"]);

/**
 * Whether Export with edits takes the original, as it is: an unedited video (the same movie, where
 * Photos would render it again, minutes for a long one), PNG or GIF (where Photos would write a JPEG).
 * An unedited HEIC, JPEG or RAW is rendered, as Photos' own Export does.
 */
export function exportsOriginal(asset: Pick<Asset, "kind" | "edited" | "uti">, originals: boolean): boolean {
  if (originals) return true;
  if (asset.edited) return false;
  return asset.kind === "video" || KEPT_ORIGINALS.has(asset.uti);
}

/** A file's extension in lowercase, `.jpeg`; none for a dotfile. */
const ext = (file: string) => extname(file).toLowerCase();

/** Images Photos shows as they are and every app opens: of a RAW+JPEG pair, the JPEG. */
const DISPLAY_IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".gif", ".heic", ".heif", ".tif", ".tiff", ".webp"]);
/** Movies macOS plays: a video's own formats, and a Live Photo's movie beside its photo. */
const MOVIE_EXTENSIONS = new Set([".mov", ".mp4", ".m4v", ".3gp", ".3g2", ".avi", ".mts", ".m2ts"]);
/** Files an export can hold beside the media itself: Photos' edit and metadata sidecars. */
const SIDECAR_EXTENSIONS = new Set([".aae", ".xmp"]);

/**
 * The file to use among those an export wrote. A video comes out in whatever format it was
 * imported in (MOV, MP4, AVI, 3GP…). A photo's original can be any format Photos imports (RAW,
 * BMP, PSD, AVIF…) and come with others: a Live Photo's movie, which is left out, or the other half
 * of a RAW+JPEG pair, where the JPEG wins, as Photos shows it unless told to use the RAW, and any
 * app opens it.
 */
export function pickExportedFile(files: string[], kind: Asset["kind"]): string | undefined {
  const media = exportedMedia(files);
  if (kind === "video") return media.find((file) => !DISPLAY_IMAGE_EXTENSIONS.has(ext(file)));
  const stills = media.filter((file) => !MOVIE_EXTENSIONS.has(ext(file)));
  return stills.find((file) => DISPLAY_IMAGE_EXTENSIONS.has(ext(file))) ?? stills[0];
}

/** A BCP 47 tag from macOS' `AppleLocale` (`it_IT`, `en_GB@rg=itzzzz`), or undefined. */
export function localeFromAppleLocale(value: string | undefined): string | undefined {
  const tag = value?.trim().split("@")[0].replace(/_/g, "-");
  if (!tag) return undefined;
  try {
    return Intl.getCanonicalLocales(tag)[0];
  } catch {
    return undefined;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar days from `date` to `now`, in local time: yesterday at 23:00 is 1 at 08:00. */
function daysAgo(date: Date, now: Date): number {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((midnight(now) - midnight(date)) / DAY_MS);
}

const capitalize = (text: string, locale?: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/** The date styles the extension shows. */
const DATE_STYLES = {
  time: { timeStyle: "short" },
  weekday: { weekday: "long" },
  dayMonth: { day: "numeric", month: "short" },
  dayMonthYear: { day: "numeric", month: "short", year: "numeric" },
  monthYear: { month: "long", year: "numeric" },
  dateTime: { dateStyle: "medium", timeStyle: "short" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

const dateFormats = new Map<string, Intl.DateTimeFormat>();
const relativeFormats = new Map<string, Intl.RelativeTimeFormat>();

/**
 * A date in the user's language, with one formatter per locale and style: making a formatter
 * costs more than using it, and a library of thousands of items formats a date for each.
 */
function formatWith(date: Date, locale: string | undefined, style: keyof typeof DATE_STYLES): string {
  const key = `${locale ?? ""} ${style}`;
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, DATE_STYLES[style]);
    dateFormats.set(key, format);
  }
  return format.format(date);
}

/** Taken within the last seven days, today included: named by its weekday, or Today and Yesterday. */
const withinWeek = (days: number) => days >= 0 && days < 7;

/** "Yesterday" and "last year" rather than "1 day ago", one formatter per locale. */
function relativeFormat(locale?: string): Intl.RelativeTimeFormat {
  let format = relativeFormats.get(locale ?? "");
  if (!format) {
    format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    relativeFormats.set(locale ?? "", format);
  }
  return format;
}

/** "Today" or "Yesterday" in the user's language, capitalised; undefined for any other day. */
function relativeDay(days: number, locale?: string): string | undefined {
  if (days !== 0 && days !== 1) return undefined;
  return capitalize(relativeFormat(locale).format(-days, "day"), locale);
}

/** How many years ago, in the user's language, capitalised: "Last year", "3 years ago". */
export const formatYearsAgo = (years: number, locale?: string) =>
  capitalize(relativeFormat(locale).format(-years, "year"), locale);

/** When an item was taken, in the user's language: "Oggi, 14:32", "martedì", "3 dic", "3 dic 2024". */
export function formatDate(date: Date, locale?: string, now = new Date()): string {
  const days = daysAgo(date, now);
  const relative = relativeDay(days, locale);
  if (relative) return `${relative}, ${formatWith(date, locale, "time")}`;
  if (withinWeek(days)) return formatWith(date, locale, "weekday");
  return formatWith(date, locale, date.getFullYear() === now.getFullYear() ? "dayMonth" : "dayMonthYear");
}

/** The date and time as Show Details gives it, short enough for its panel: "11 dic 2026, 10:00". */
export const formatDateTime = (date: Date, locale?: string) => formatWith(date, locale, "dateTime");

/** A video's length as `m:ss` or `h:mm:ss`. */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export type Section<T> = { key: string; title: string; items: T[] };

/**
 * Items grouped by when they were taken, as in Photos: Today, Yesterday, the weekday within the
 * last week, then the month ("November 2026"), in the user's language. Takes items newest first
 * and keeps their order; a date in the future goes to its month.
 */
export function dateSections<T>(
  items: T[],
  dateOf: (item: T) => Date,
  locale?: string,
  now = new Date(),
): Section<T>[] {
  const sections = new Map<string, Section<T>>();
  for (const item of items) {
    const date = dateOf(item);
    const days = daysAgo(date, now);
    const recent = withinWeek(days);
    // A date still to come keeps to itself, rather than pulling the rest of its month above Today.
    const month = `${days < 0 ? "later" : "month"} ${date.getFullYear()}-${date.getMonth() + 1}`;
    const key = recent ? `day ${days}` : month;
    let section = sections.get(key);
    if (!section) {
      const title =
        relativeDay(days, locale) ?? capitalize(formatWith(date, locale, recent ? "weekday" : "monthYear"), locale);
      section = { key, title, items: [] };
      sections.set(key, section);
    }
    section.items.push(item);
  }
  return [...sections.values()];
}

/**
 * `text` as a SQL string literal for `LIKE … ESCAPE '\'` that finds it anywhere: its own `%`, `_`
 * and backslashes match themselves, quotes are doubled and control characters dropped.
 */
export function likeContains(text: string): string {
  const escaped = text
    .replace(/\p{Cc}/gu, "")
    .replace(/[\\%_]/g, "\\$&")
    .replace(/'/g, "''");
  return `'%${escaped}%'`;
}

/** A span of time: from `start`, before `end`. */
export type DateSpan = { start: Date; end: Date };

/** A calendar year in local time: from New Year's midnight where the user is, to the next. */
export const yearSpan = (year: number): DateSpan => ({ start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1) });

/** The day `years` years before `now`'s, from local midnight, widened by `days` either side. */
export const dayYearsAgo = (now: Date, years: number, days = 0): DateSpan => ({
  start: new Date(now.getFullYear() - years, now.getMonth(), now.getDate() - days),
  end: new Date(now.getFullYear() - years, now.getMonth(), now.getDate() + days + 1),
});

/** The span a typed `YYYY`, `YYYY-MM` or `YYYY-MM-DD` names, in local time; undefined for anything else. */
export function parseDateQuery(text: string): DateSpan | undefined {
  const match = /^([1-9][0-9]{3})(?:-([0-9]{1,2})(?:-([0-9]{1,2}))?)?$/.exec(text.trim());
  if (!match) return undefined;
  const year = Number(match[1]);
  if (match[2] === undefined) return yearSpan(year);
  const month = Number(match[2]) - 1;
  if (month < 0 || month > 11) return undefined;
  if (match[3] === undefined) return { start: new Date(year, month, 1), end: new Date(year, month + 1, 1) };
  const day = Number(match[3]);
  const start = new Date(year, month, day);
  // 2026-02-30 would roll over into March.
  if (start.getMonth() !== month || start.getDate() !== day) return undefined;
  return { start, end: new Date(year, month, day + 1) };
}

/** The files an export wrote that a person wants: the media, without hidden files or Photos' sidecars. */
export function exportedMedia(files: string[]): string[] {
  return files.filter((file) => !file.startsWith(".") && !SIDECAR_EXTENSIONS.has(ext(file))).sort();
}

/**
 * `names`, or each numbered with the first of 2, 3… that leaves every one free, the way Finder's
 * Keep Both names a copy: an export never replaces a file already in the folder, and the files of
 * one item (a Live Photo's photo and movie) keep one name.
 */
export function freeNames(names: string[], taken: (name: string) => boolean): string[] {
  if (!names.some(taken)) return names;
  for (let n = 2; ; n++) {
    const candidates = names.map((name) => {
      const { name: stem, ext: suffix } = parse(name);
      return `${stem} ${n}${suffix}`;
    });
    if (!candidates.some(taken)) return candidates;
  }
}

/** `name`, or the first of `name 2`, `name 3`… that `taken` says is free. */
export const freeName = (name: string, taken: (name: string) => boolean) => freeNames([name], taken)[0];

/** Photo and video formats Photos imports: common images, camera RAW, and the movies macOS plays. */
const IMPORTABLE_EXTENSIONS = new Set([
  ...[
    ...["jpg", "jpeg", "jpe", "png", "gif", "heic", "heif", "hif", "tif", "tiff", "bmp", "webp", "avif", "jxl", "psd"],
    ...["dng", "cr2", "cr3", "crw", "nef", "nrw", "arw", "srf", "sr2", "orf", "raf", "rw2", "pef", "srw", "3fr", "erf"],
  ].map((ext) => `.${ext}`),
  ...MOVIE_EXTENSIONS,
]);

/** Whether Photos can import the file, by its extension. */
export const isImportable = (file: string) => IMPORTABLE_EXTENSIONS.has(ext(file));

/** The files Photos can import among `files`, and how many it can't. */
export function importable(files: string[]): { files: string[]; skipped: number } {
  const kept = files.filter(isImportable);
  return { files: kept, skipped: files.length - kept.length };
}

const pad = (value: number) => String(value).padStart(2, "0");

/** The day as `2026-12-11`, in local time. */
const dayStamp = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * A name for an image pasted from the clipboard, as macOS names a screenshot, without the extension
 * its format adds: `Clipboard Image 2026-12-11 at 10.15.32`.
 */
export function clipboardImageName(date: Date): string {
  const time = `${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}`;
  return `Clipboard Image ${dayStamp(date)} at ${time}`;
}

/** A date in ISO 8601, in local time with its offset: `2026-12-10T21:14:05+01:00`. */
export function localIso(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const hours = pad(Math.floor(Math.abs(offset) / 60));
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return `${dayStamp(date)}T${time}${offset < 0 ? "-" : "+"}${hours}:${pad(Math.abs(offset) % 60)}`;
}

/** `Imported 3 items`, `Exported 1 file`: a count with its noun, singular for one. */
export const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
