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
  favorite: boolean;
  /** The item has edits in Photos, so its original is not what Photos shows. */
  edited: boolean;
  /** Uniform type of the original file, such as `public.heic`. */
  uti: string;
  /** Seconds, for a video. */
  duration: number;
};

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
