import { icons } from "@iconify-json/lucide";
import type { Project } from "./model";

// T3's palette order is part of how it assigns colors to project names.
const colors = {
  gray: "#99a1af",
  red: "#ff6467",
  orange: "#ff8904",
  amber: "#ffb900",
  yellow: "#fdc700",
  lime: "#9ae600",
  green: "#05df72",
  emerald: "#00d492",
  teal: "#00d5be",
  cyan: "#00d3f3",
  sky: "#00bcff",
  blue: "#51a2ff",
  indigo: "#7c86ff",
  violet: "#a684ff",
  purple: "#c27aff",
  fuchsia: "#ed6aff",
  pink: "#fb64b6",
  rose: "#ff637e",
};
const palette = Object.values(colors);

function svg(size: number, content: string) {
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 ${size} ${size}">${content}</svg>`;
  return "data:image/svg+xml;base64," + Buffer.from(xml).toString("base64");
}

function lucide(name: string, color: string) {
  const body = icons.icons[name]?.body;
  return body && svg(24, body.replaceAll("currentColor", color));
}

export const subagentIcon = lucide("bot", "#99a1af");

function initials(title: string) {
  const words = title.match(/[\p{L}\p{N}]+/gu);
  if (!words) return "PR";
  const [first, ...rest] = Array.from(words[0]);
  if (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]$/u.test(first)) return first;
  const second = rest.find((c) => /\p{N}/u.test(c)) ?? (words.length > 1 ? Array.from(words.at(-1)!)[0] : rest.at(-1));
  return (first + (second ?? first)).toUpperCase();
}

// Reuse one segmenter. Creating one per call is comparatively slow.
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// Raycast treats a string icon as a URL or file path unless it is an emoji. Linked
// machines supply this value, so accept only a few emoji graphemes.
function isEmoji(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 32) return false;
  const graphemes = [...segmenter.segment(value)];
  return (
    graphemes.length > 0 &&
    graphemes.length <= 2 &&
    graphemes.every(({ segment }) => /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator})/u.test(segment)) &&
    !/[:/.\\]/.test(value)
  );
}

// Widgets re-render every second while a timer runs. Encode each icon once.
const cache = new Map<string, string>();

export function projectIcon(project: Project, favicon?: string) {
  const key = JSON.stringify([project.title, project.projectIcon, favicon]);
  let image = cache.get(key);
  if (image === undefined) {
    if (cache.size >= 500) cache.clear();
    image = renderProjectIcon(project, favicon);
    cache.set(key, image);
  }
  return image;
}

function renderProjectIcon(project: Project, favicon?: string) {
  const icon = project.projectIcon;
  if (icon?.kind === "emoji" && isEmoji(icon.emoji)) return icon.emoji;
  if (!icon && favicon) return favicon;
  const title = project.title.normalize("NFKC").trim();
  let hash = 0;
  for (const c of title.toLowerCase() || "project") hash = (hash * 31 + c.codePointAt(0)!) % palette.length;
  const color =
    icon && "color" in icon && Object.hasOwn(colors, icon.color)
      ? colors[icon.color as keyof typeof colors]
      : palette[hash];
  if (icon?.kind === "lucide") {
    const image = lucide(icon.name, color);
    if (image) return image;
  }
  const text = icon?.kind === "monogram" ? icon.text.replace(/[^\p{L}\p{N}\p{M}]/gu, "") : initials(title);
  return svg(
    16,
    `<rect width="16" height="16" rx="4" fill="${color}" opacity=".14"/>
    <text x="8" y="11" text-anchor="middle" font-family="Menlo,monospace" font-weight="700" font-size="9" fill="${color}">${text}</text>`,
  );
}
