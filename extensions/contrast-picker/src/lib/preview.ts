import { environment } from "@raycast/api";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { RGB, toHex } from "./color";
import { MatrixCell, PairLevel } from "./matrix";
import { Swatch } from "./palette";

const PREVIEW_DIR = join(environment.supportPath, "previews");
const WIDTH = 640;
const SAMPLE = "The quick brown fox jumps over the lazy dog";
const SHORT_SAMPLE = "Aa Bb Cc 123";

let cleaned = false;

/** Removes previews from earlier sessions so the folder does not grow forever. */
function ensureDir() {
  if (!cleaned) {
    rmSync(PREVIEW_DIR, { recursive: true, force: true });
    cleaned = true;
  }
  if (!existsSync(PREVIEW_DIR)) mkdirSync(PREVIEW_DIR, { recursive: true });
}

/**
 * Writes an SVG card that shows the text color on the background at the chosen size and weight,
 * and returns a Markdown image for it.
 */
export function previewImage(label: string, fg: RGB, bg: RGB, sizePx: number, weight: number): string {
  ensureDir();
  const fgHex = toHex(fg);
  const bgHex = toHex(bg);
  const sample = Math.min(sizePx, 48);
  const height = Math.round(48 + 22 + 16 + sample * 1.3 + 32);
  const file = join(
    PREVIEW_DIR,
    `${label.replace(/\W+/g, "-")}-${fgHex.slice(1)}-${bgHex.slice(1)}-${sizePx}-${weight}.svg`,
  );

  // Long sample when it fits in one line (about 0.52em per character), short sample otherwise.
  const text = SAMPLE.length * sample * 0.52 <= WIDTH - 56 ? SAMPLE : SHORT_SAMPLE;

  if (!existsSync(file)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">
  <rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${height - 1}" rx="14" fill="${bgHex}" stroke="#8884" />
  <g fill="${fgHex}" font-family="-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif">
    <text x="28" y="56" font-size="22" font-weight="600">${escapeXml(label)}</text>
    <text x="28" y="${Math.round(56 + 16 + sample * 1.05)}" font-size="${sample}" font-weight="${weight}">${text}</text>
  </g>
</svg>`;
    writeFileSync(file, svg);
  }

  return `![${escapeMarkdown(label)}](${pathToFileURL(file).href}?raycast-width=${WIDTH}&raycast-height=${height})`;
}

/** Writes an SVG once (the name must change when the content changes) and returns a Markdown image. */
function svgImage(name: string, alt: string, width: number, height: number, body: () => string): string {
  ensureDir();
  const file = join(PREVIEW_DIR, `${name.replace(/[^\w-]+/g, "-")}.svg`);
  if (!existsSync(file)) {
    writeFileSync(
      file,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body()}</svg>`,
    );
  }
  return `![${escapeMarkdown(alt)}](${pathToFileURL(file).href}?raycast-width=${width}&raycast-height=${height})`;
}

const FONT = `-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif`;

/** Badge colors. White text has at least 4.5:1 on each of them. */
const LEVEL_FILL: Record<PairLevel, string> = {
  aaa: "#166534",
  aa: "#15803d",
  aaLarge: "#a16207",
  fail: "#991b1b",
};

const SHORT_LEVEL: Record<PairLevel, string> = { aaa: "AAA", aa: "AA", aaLarge: "Large", fail: "Fail" };

/**
 * A grid of every pair: rows are the text color, columns are the background.
 * Each cell shows "Aa" in the text color on the background, with the ratio and level in a badge.
 */
export function matrixImage(colors: RGB[], cells: (MatrixCell | undefined)[][], tag: string): string {
  const n = colors.length;
  const cell = Math.max(52, Math.min(88, Math.floor(600 / n)));
  const head = 44;
  const width = head + n * cell + 8;
  const height = head + n * cell + 8;
  const hexes = colors.map(toHex);
  const name = `matrix-${tag}-${hexes.map((hex) => hex.slice(1)).join("-")}`;

  return svgImage(name, "Palette matrix", width, height, () => {
    const parts: string[] = [`<g font-family="${FONT}">`];
    hexes.forEach((hex, i) => {
      const x = head + i * cell + cell / 2;
      const y = head + i * cell + cell / 2;
      parts.push(
        `<circle cx="${x}" cy="16" r="10" fill="${hex}" stroke="#8888" />`,
        `<text x="${x}" y="40" font-size="11" fill="#888" text-anchor="middle">${i + 1}</text>`,
        `<circle cx="16" cy="${y}" r="10" fill="${hex}" stroke="#8888" />`,
        `<text x="36" y="${y + 4}" font-size="11" fill="#888" text-anchor="middle">${i + 1}</text>`,
      );
    });
    cells.forEach((row, i) =>
      row.forEach((value, j) => {
        const x = head + j * cell;
        const y = head + i * cell;
        if (!value) {
          parts.push(
            `<rect x="${x + 2}" y="${y + 2}" width="${cell - 4}" height="${cell - 4}" rx="8" fill="none" stroke="#8884" stroke-dasharray="4 4" />`,
          );
          return;
        }
        const bar = Math.round(cell * 0.3);
        parts.push(
          `<rect x="${x + 2}" y="${y + 2}" width="${cell - 4}" height="${cell - 4}" rx="8" fill="${hexes[j]}" stroke="#8884" />`,
          `<text x="${x + cell / 2}" y="${y + (cell - bar) / 2 + cell * 0.12}" font-size="${Math.round(cell * 0.3)}" font-weight="600" fill="${hexes[i]}" text-anchor="middle">Aa</text>`,
          `<path d="M${x + 2} ${y + cell - 2 - bar} h${cell - 4} v${bar - 8} a8 8 0 0 1 -8 8 h${-(cell - 20)} a8 8 0 0 1 -8 -8 z" fill="${LEVEL_FILL[value.level]}" />`,
          `<text x="${x + cell / 2}" y="${y + cell - 2 - bar / 2 + 4}" font-size="${Math.max(10, Math.round(cell * 0.15))}" font-weight="600" fill="#ffffff" text-anchor="middle">${(Math.floor(value.ratio * 10) / 10).toFixed(1)} ${SHORT_LEVEL[value.level]}</text>`,
        );
      }),
    );
    parts.push(`</g>`);
    return parts.join("");
  });
}

/** A strip of palette swatches with the step, hex and contrast on white (W) and black (B). */
export function paletteImage(swatches: Swatch[]): string {
  const column = 58;
  const width = swatches.length * column;
  const height = 168;
  const name = `palette-${swatches.map((s) => toHex(s.rgb).slice(1)).join("")}`;
  return svgImage(name, "Palette", width, height, () => {
    const parts: string[] = [`<g font-family="${FONT}" text-anchor="middle">`];
    swatches.forEach((swatch, i) => {
      const x = i * column;
      const hex = toHex(swatch.rgb);
      const ink = swatch.onBlack >= swatch.onWhite ? "#000000" : "#ffffff";
      const short = (ratio: number) => (Math.floor(ratio * 10) / 10).toFixed(1);
      parts.push(
        `<rect x="${x + 2}" y="2" width="${column - 4}" height="${height - 4}" rx="8" fill="${hex}" stroke="${swatch.base ? "#888" : "#8884"}" stroke-width="${swatch.base ? 3 : 1}" />`,
        `<text x="${x + column / 2}" y="28" font-size="14" font-weight="700" fill="${ink}">${swatch.step}</text>`,
        `<text x="${x + column / 2}" y="46" font-size="9" fill="${ink}">${hex.slice(1)}</text>`,
        `<rect x="${x + 7}" y="${height - 62}" width="${column - 14}" height="24" rx="5" fill="#ffffff" />`,
        `<text x="${x + column / 2}" y="${height - 46}" font-size="10" font-weight="600" fill="#404040"><tspan fill="${hex}">●</tspan> ${short(swatch.onWhite)}</text>`,
        `<rect x="${x + 7}" y="${height - 34}" width="${column - 14}" height="24" rx="5" fill="#000000" />`,
        `<text x="${x + column / 2}" y="${height - 18}" font-size="10" font-weight="600" fill="#d4d4d4"><tspan fill="${hex}">●</tspan> ${short(swatch.onBlack)}</text>`,
      );
      if (swatch.base)
        parts.push(`<text x="${x + column / 2}" y="${height - 76}" font-size="9" fill="${ink}">base</text>`);
    });
    parts.push(`</g>`);
    return parts.join("");
  });
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function escapeMarkdown(value: string): string {
  return value.replace(/[[\]]/g, "");
}
