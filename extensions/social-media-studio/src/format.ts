// Plain functions with no Raycast import, so that they can be tested with Node.
import { extname } from "node:path";

const MEDIA_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
};

/** The type of a picture or video file, by its name; undefined for any other file. */
export function mediaType(path: string): string | undefined {
  return MEDIA_TYPES[extname(path).toLowerCase()];
}

/** Networks that call a post with several files a carousel. */
const CAROUSEL_PLATFORMS = ["INSTAGRAM", "THREADS", "LINKEDIN", "LINKEDIN_PAGE"];

/** The post type the API expects for these files on this network. */
export function postTypeFor(platform: string, mimetypes: string[]): string {
  if (mimetypes.length === 0) return "TEXT";
  if (mimetypes.length > 1) return CAROUSEL_PLATFORMS.includes(platform) ? "CAROUSEL" : "MULTIPLE_IMAGES";
  if (mimetypes[0].startsWith("image/")) return "IMAGE";
  return platform === "INSTAGRAM" ? "REEL" : "VIDEO";
}

/**
 * Other people's words as plain text in a Detail view: unescaped, a picture in a message would load from
 * its sender's server, and a link could show an address that it does not open.
 */
export function plainMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~&:/@]/g, (character) => `\\${character}`).replace(/\r?\n/g, "  \n");
}

export function firstLine(text: string | null | undefined, max = 80): string {
  const line = (text ?? "").trim().split("\n")[0];
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/** "+12%" against the period before; empty when there is nothing to compare with. */
export function change(current: number, previous: number | null): string {
  if (!previous) return "";
  const percent = Math.round(((current - previous) / Math.abs(previous)) * 100);
  return `${percent > 0 ? "+" : ""}${percent}%`;
}

/** The last `days` days, today included, as the calendar days of the person's own time zone. */
export function lastDays(days: number, today = new Date()): { startDate: string; endDate: string } {
  const day = (offset: number) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };
  return { startDate: day(days - 1), endDate: day(0) };
}

const VARIABLE = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

/**
 * Fills the variables of a saved reply, as the app's inbox does: {{contact.name}} (or {{name}}),
 * {{account.name}} and {{trigger.platform}} (or {{platform}}). One without a value stays as it is written.
 */
export function fillSavedReply(
  text: string,
  values: { contact?: string | null; account?: string | null; platform: string },
): string {
  const known: Record<string, string | null | undefined> = {
    "contact.name": values.contact,
    name: values.contact,
    "account.name": values.account,
    "trigger.platform": values.platform,
    platform: values.platform,
  };
  return text.replace(VARIABLE, (token, name: string) => known[name]?.trim() || token);
}

/** The first variable that is still in a reply, as it is written. */
export function openVariable(text: string): string | undefined {
  return text.match(VARIABLE)?.[0];
}
