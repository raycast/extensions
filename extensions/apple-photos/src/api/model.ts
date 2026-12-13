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

/** A location from Photos' coordinates, which are -180 when the item has none. */
export function locationOf(latitude: number | null, longitude: number | null): Location | undefined {
  if (latitude === null || longitude === null) return undefined;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || (latitude === 0 && longitude === 0)) return undefined;
  return { latitude, longitude };
}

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

export const MEDIA_FILTERS = [
  { value: "all", title: "All Items" },
  { value: "photos", title: "Photos" },
  { value: "videos", title: "Videos" },
  { value: "screenshots", title: "Screenshots" },
  { value: "favorites", title: "Favorites" },
] as const;

export type MediaFilter = (typeof MEDIA_FILTERS)[number]["value"];

const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;

/** Photos' id for an item from its UUID. */
export const photosId = (uuid: string) => `${uuid}/L0/001`;

export const isUuid = (value: string) => UUID.test(value);

/**
 * The UUIDs in what `search for` returns, a list Photos prints as
 * `media item id <UUID>/L0/001, media item id …`, each once and in the order given.
 */
export function parseMediaItemIds(output: string): string[] {
  const found = new Set<string>();
  for (const match of output.matchAll(/media item id "?([0-9A-Fa-f-]{36})\/L0\/\d{3}/g)) {
    const uuid = match[1].toUpperCase();
    if (isUuid(uuid)) found.add(uuid);
  }
  return [...found];
}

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

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".gif", ".heic", ".heif", ".tif", ".tiff", ".webp"]);
/** Files an export can hold beside the media itself: Photos' edit and metadata sidecars. */
const SIDECAR_EXTENSIONS = new Set([".aae", ".xmp"]);

/** The file to copy among those an export wrote: a Live Photo's original comes with its movie. */
export function pickExportedFile(files: string[], kind: Asset["kind"]): string | undefined {
  const ext = (file: string) => file.slice(file.lastIndexOf(".")).toLowerCase();
  const isImage = (file: string) => IMAGE_EXTENSIONS.has(ext(file));
  // A video comes out in whatever format it was imported in (MOV, MP4, AVI, 3GP…): anything but an image or a sidecar.
  const matches = kind === "video" ? (file: string) => !isImage(file) && !SIDECAR_EXTENSIONS.has(ext(file)) : isImage;
  return [...files].sort().find((file) => !file.startsWith(".") && matches(file));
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

/** When an item was taken, in the user's language: "Oggi, 14:32", "martedì", "3 dic", "3 dic 2024". */
export function formatDate(date: Date, locale?: string, now = new Date()): string {
  const days = daysAgo(date, now);
  const time = date.toLocaleTimeString(locale, { timeStyle: "short" });
  if (days === 0 || days === 1) {
    const day = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-days, "day");
    return `${day.charAt(0).toLocaleUpperCase(locale) + day.slice(1)}, ${time}`;
  }
  if (days > 1 && days < 7) return date.toLocaleDateString(locale, { weekday: "long" });
  if (date.getFullYear() === now.getFullYear())
    return date.toLocaleDateString(locale, { day: "numeric", month: "short" });
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}

/** A video's length as `m:ss` or `h:mm:ss`. */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
