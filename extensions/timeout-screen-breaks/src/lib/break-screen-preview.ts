import { BreakScreenFont, buildScreen, BreakScreenStyle, ScreenItem, ScreenSpec } from "./break-screen";
import { formatClock } from "./duration";
import { Timeout } from "./types";

/** What the preview shows: the texts and length of a break, and the opacity from the preferences. */
export type PreviewSample = Pick<Timeout, "name" | "message" | "breakSeconds"> & { opacity: number };

const WIDTH = 1280;
const HEIGHT = 800;
/** How far along the previewed break is, so the progress color is visible. */
const PROGRESS = 0.35;
/** Stands in for the accent color from System Settings, which the preview can't read. */
const SYSTEM_ACCENT = "#0A84FF";

const FONT_FAMILIES: Record<BreakScreenFont, string> = {
  system: "-apple-system, system-ui, 'Helvetica Neue', sans-serif",
  rounded: "ui-rounded, 'SF Pro Rounded', -apple-system, sans-serif",
  serif: "ui-serif, 'New York', Georgia, serif",
  monospaced: "ui-monospace, 'SF Mono', Menlo, monospace",
};

function escapeXml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Breaks text into the two lines that fit on the break screen, estimating the width of the characters. */
function wrap(text: string, width: number, fontSize: number): string[] {
  const maxChars = Math.floor(width / (fontSize * 0.5));
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      if (line && line.length + 1 + word.length > maxChars) {
        lines.push(line);
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    lines.push(line);
  }
  return lines.slice(0, 2);
}

function renderText(lines: string[], item: ScreenItem, top: number, color: string, weight: number, opacity: number) {
  const size = item.fontSize ?? 20;
  return lines
    .map(
      (line, index) =>
        `<text x="${WIDTH / 2}" y="${top + size * (0.95 + index * 1.2)}" font-size="${size}" font-weight="${weight}" ` +
        `text-anchor="middle" fill="${color}" fill-opacity="${opacity}">${escapeXml(line)}</text>`,
    )
    .join("");
}

function renderItem(item: ScreenItem, spec: ScreenSpec, sample: PreviewSample): string {
  const accent = spec.accent ?? SYSTEM_ACCENT;
  const left = (WIDTH - item.width) / 2;
  const top = HEIGHT / 2 - item.y - item.height;

  switch (item.kind) {
    case "name":
      return renderText([item.text ?? ""], item, top, spec.text, 600, 0.95);
    case "message":
      return renderText(wrap(item.text ?? "", item.width, item.fontSize ?? 20), item, top, spec.text, 400, 0.7);
    case "countdown":
      return renderText([formatClock(sample.breakSeconds * (1 - PROGRESS))], item, top, spec.text, 300, 1);
    case "bar": {
      const bar = (width: number, color: string, opacity: number) =>
        `<rect x="${left}" y="${top}" width="${width}" height="${item.height}" rx="${item.height / 2}" fill="${color}" fill-opacity="${opacity}"/>`;
      return bar(item.width, spec.text, 0.2) + bar(item.width * PROGRESS, accent, 1);
    }
    case "ring": {
      const stroke = item.width * 0.04;
      const radius = (item.width - stroke) / 2;
      const length = 2 * Math.PI * radius;
      const center = `cx="${WIDTH / 2}" cy="${top + item.height / 2}" r="${radius}" fill="none" stroke-width="${stroke}"`;
      return (
        `<circle ${center} stroke="${spec.text}" stroke-opacity="0.2"/>` +
        `<circle ${center} stroke="${accent}" stroke-linecap="round" stroke-dasharray="${length * PROGRESS} ${length}" ` +
        `transform="rotate(-90 ${WIDTH / 2} ${top + item.height / 2})"/>`
      );
    }
    case "buttons": {
      const color = spec.dark ? "#FFFFFF" : "#000000";
      return ["Snooze", "Skip Break"]
        .map((title, index) => {
          const x = left + index * 220;
          return (
            `<rect x="${x}" y="${top + 4}" width="200" height="28" rx="8" fill="${color}" fill-opacity="0.2"/>` +
            `<text x="${x + 100}" y="${top + 23}" font-size="15" text-anchor="middle" fill="${color}" ` +
            `font-family="${FONT_FAMILIES.system}">${title}</text>`
          );
        })
        .join("");
    }
  }
}

/** A stand-in for the user's desktop, so the opacity of the break screen is visible. */
const DESKTOP =
  `<rect width="${WIDTH}" height="${HEIGHT}" fill="#5B8DB8"/>` +
  `<rect width="${WIDTH}" height="28" fill="#FFFFFF" fill-opacity="0.6"/>` +
  `<rect x="90" y="90" width="620" height="460" rx="14" fill="#FFFFFF"/>` +
  `<rect x="600" y="270" width="580" height="430" rx="14" fill="#1E1E1E"/>`;

/** Draws the break screen as an SVG image. */
export function renderPreviewSvg(style: BreakScreenStyle, sample: PreviewSample): string {
  const spec = buildScreen(style, {
    name: sample.name,
    message: sample.message,
    durationSeconds: sample.breakSeconds,
    hasButtons: true,
    opacity: sample.opacity,
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH / 2}" height="${HEIGHT / 2}" viewBox="0 0 ${WIDTH} ${HEIGHT}" ` +
    `font-family="${FONT_FAMILIES[spec.font]}">` +
    `<defs><linearGradient id="background" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${spec.background}"/>` +
    `<stop offset="1" stop-color="${spec.backgroundEnd ?? spec.background}"/>` +
    `</linearGradient></defs>` +
    DESKTOP +
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#background)" fill-opacity="${spec.opacity}"/>` +
    spec.items.map((item) => renderItem(item, spec, sample)).join("") +
    `</svg>`
  );
}

/** The preview as Markdown for a detail view. */
export function renderPreviewMarkdown(style: BreakScreenStyle, sample: PreviewSample): string {
  const data = Buffer.from(renderPreviewSvg(style, sample)).toString("base64");
  return `![Break screen preview](data:image/svg+xml;base64,${data})`;
}
