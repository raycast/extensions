import { escapeMarkdown } from "@chrismessina/raycast-markdown-kit";
import { Color, Image } from "@raycast/api";

export function avatarIcon(url: string | null | undefined, fallback: Image.ImageLike): Image.ImageLike {
  return url ? { source: url, mask: Image.Mask.Circle } : fallback;
}

// Bookface uses "/company/thumb/missing.png" (relative) for "no logo".
export function logoIcon(url: string | null | undefined, fallback: Image.ImageLike): Image.ImageLike {
  if (!url || !/^https?:/.test(url) || url.includes("missing.png")) return fallback;
  return { source: url };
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

// Plain text from Bookface (a name, title, role or one-liner) as inline
// Markdown that renders as written. Prose bodies are already Markdown and stay
// as they are. A missing value (a column a newer yc dropped) renders as nothing.
export const plain = (text: string | null | undefined) => (text ? escapeMarkdown(text, { newlines: "space" }) : "");
