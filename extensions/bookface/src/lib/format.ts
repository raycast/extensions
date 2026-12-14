import { Color, Image } from "@raycast/api";

export function avatarIcon(url: string | null | undefined, fallback: Image.ImageLike): Image.ImageLike {
  return url ? { source: url, mask: Image.Mask.Circle } : fallback;
}

// Bookface uses "/company/thumb/missing.png" (relative) for "no logo".
export function logoIcon(url: string | null | undefined, fallback: Image.ImageLike): Image.ImageLike {
  if (!url || !/^https?:/.test(url) || url.includes("missing.png")) return fallback;
  return { source: url };
}

export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()<>#+!|~-]/g, "\\$&");
}

export function markdownLink(title: string, url: string): string {
  // Backslashes first, or an existing "\" would cancel the escape added to a bracket.
  const safeTitle = title.replace(/\\/g, "\\\\").replace(/\]/g, "\\]").replace(/\[/g, "\\[");
  return `[${safeTitle}](${url})`;
}

export function relativeDate(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.round((now - then) / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.round(months / 12)}y ago`;
}

// yc fills empty fields with "Unspecified" (e.g. industries: ["Unspecified"]).
export function specified(values: (string | null | undefined)[] | null | undefined): string[] {
  return (values ?? []).filter((v): v is string => !!v && v.trim() !== "" && v !== "Unspecified");
}

export function fullName(first?: string | null, last?: string | null): string {
  return `${first ?? ""} ${last ?? ""}`.trim();
}

export const companyUrl = (id: number) => `https://bookface.ycombinator.com/company/${id}`;
export const userUrl = (id: number) => `https://bookface.ycombinator.com/user/${id}`;

// Values measured from search.companies' `status` filter on yc 0.0.32.
const STATUS_COLORS: Record<string, Color> = {
  active: Color.Green,
  inactive: Color.SecondaryText,
  acquired: Color.Blue,
  public: Color.Purple,
};

// `yc me` sends "acquired", the company search "Acquired" or "Not YC": only the
// first letter is raised, so "Not YC" keeps its capitals.
export function statusTag(status: string): { text: string; color?: Color } {
  return { text: status.charAt(0).toUpperCase() + status.slice(1), color: STATUS_COLORS[status.toLowerCase()] };
}

// A fenced code block one backtick longer than the longest run in the text,
// so text that itself contains ``` cannot close the fence early.
export function codeBlock(text: string, language = ""): string {
  const longest = [...text.matchAll(/`+/g)].reduce((max, run) => Math.max(max, run[0].length), 0);
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${language}\n${text}\n${fence}`;
}
