import type { BoardTheme, Orientation, Position } from "../types";
import { PIECES } from "./pieces";

const THEMES: Record<BoardTheme, { light: string; dark: string; hl: string }> = {
  brown: { light: "#f0d9b5", dark: "#b58863", hl: "rgba(255, 213, 0, 0.45)" },
  green: { light: "#eeeed2", dark: "#769656", hl: "rgba(255, 235, 59, 0.5)" },
  blue: { light: "#dee3e6", dark: "#8ca2ad", hl: "rgba(80, 160, 255, 0.45)" },
  gray: { light: "#e0e0e0", dark: "#9e9e9e", hl: "rgba(255, 193, 7, 0.5)" },
};

const SQ = 45; // Square size in board units
const PIECE_VIEWBOX = 100; // Piece SVG coordinate system (100x100)
const MARGIN = 14; // Margin for the coordinate labels
const SIZE = SQ * 8 + MARGIN * 2;

/** Parse the piece placement of a FEN into an 8x8 array [rank8..rank1][a..h] */
function parseFen(fen: string): (string | null)[][] {
  return fen
    .split(" ")[0]
    .split("/")
    .map((row) => {
      const out: (string | null)[] = [];
      for (const ch of row) {
        if (/\d/.test(ch)) out.push(...Array<null>(Number(ch)).fill(null));
        else out.push((ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase());
      }
      return out;
    });
}

function squareToIdx(sq: string): { file: number; rank: number } {
  return { file: sq.charCodeAt(0) - 97, rank: 8 - Number(sq[1]) }; // rank: 0 = 8th rank
}

export interface BoardOptions {
  theme?: BoardTheme;
  orientation?: Orientation;
  /** Rendered width in pixels */
  pixels?: number;
  dark?: boolean;
}

/** Render the board as an SVG string */
export function renderBoardSvg(pos: Position, opts: BoardOptions = {}): string {
  const { theme = "brown", orientation = "white", pixels = 360, dark = false } = opts;
  const colors = THEMES[theme];
  const flip = orientation === "black";
  const grid = parseFen(pos.fen);
  const bg = dark ? "#2b2b2b" : "#f5f5f5";
  const fg = dark ? "#bbbbbb" : "#555555";

  // Map board coordinates (file, rank) to canvas position
  const place = (file: number, rank: number) => ({
    x: MARGIN + (flip ? 7 - file : file) * SQ,
    y: MARGIN + (flip ? 7 - rank : rank) * SQ,
  });

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="0 0 ${SIZE} ${SIZE}">`;
  svg += `<rect width="${SIZE}" height="${SIZE}" rx="6" fill="${bg}"/>`;

  // Squares
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const { x, y } = place(file, rank);
      const isLight = (file + rank) % 2 === 0;
      svg += `<rect x="${x}" y="${y}" width="${SQ}" height="${SQ}" fill="${isLight ? colors.light : colors.dark}"/>`;
    }
  }

  // Highlight the last move
  for (const sq of [pos.from, pos.to]) {
    if (!sq) continue;
    const { file, rank } = squareToIdx(sq);
    const { x, y } = place(file, rank);
    svg += `<rect x="${x}" y="${y}" width="${SQ}" height="${SQ}" fill="${colors.hl}"/>`;
  }

  // Coordinates
  for (let i = 0; i < 8; i++) {
    const fileChar = String.fromCharCode(97 + (flip ? 7 - i : i));
    const rankChar = String(flip ? i + 1 : 8 - i);
    svg += `<text x="${MARGIN + i * SQ + SQ / 2}" y="${SIZE - 3}" font-size="10" font-family="sans-serif" text-anchor="middle" fill="${fg}">${fileChar}</text>`;
    svg += `<text x="${MARGIN / 2}" y="${MARGIN + i * SQ + SQ / 2 + 3.5}" font-size="10" font-family="sans-serif" text-anchor="middle" fill="${fg}">${rankChar}</text>`;
  }

  // Pieces: define each used piece once, then reference it with <use>
  const used = new Set<string>();
  for (const row of grid) for (const piece of row) if (piece) used.add(piece);
  if (used.size) {
    svg += `<defs>${[...used].map((k) => `<g id="p-${k}">${PIECES[k]}</g>`).join("")}</defs>`;
  }
  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const piece = grid[rank][file];
      if (!piece) continue;
      const { x, y } = place(file, rank);
      // Sahne sizing: 90% of the square (95% for pawns), centered
      const size = SQ * (piece[1] === "P" ? 0.95 : 0.9);
      const scale = size / PIECE_VIEWBOX;
      const off = (SQ - size) / 2;
      svg += `<use href="#p-${piece}" transform="translate(${x + off} ${y + off}) scale(${scale})"/>`;
    }
  }

  svg += `</svg>`;
  return svg;
}

/** Build an image embeddable in Raycast markdown (data URI) */
export function boardMarkdown(pos: Position, opts: BoardOptions = {}): string {
  const svg = renderBoardSvg(pos, opts);
  const b64 = Buffer.from(svg, "utf8").toString("base64");
  return `![board](data:image/svg+xml;base64,${b64})`;
}
