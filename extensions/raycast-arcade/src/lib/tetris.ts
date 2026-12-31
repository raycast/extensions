import { svgDataUrl } from "./svg";

/** Tetris on the standard 10×20 well. The widget steps gravity at `gravityMs` for the level. */
export const COLUMNS = 10;
export const ROWS = 20;

export type Kind = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
export type Point = { x: number; y: number };
export type Piece = { kind: Kind; cells: Point[]; size: number; x: number; y: number };
export type Tetris = {
  status: "ready" | "playing" | "paused" | "over";
  board: (Kind | null)[][];
  piece?: Piece;
  next: Kind;
  bag: Kind[];
  score: number;
  lines: number;
  level: number;
};

const shapes: Record<Kind, string[]> = {
  I: ["....", "XXXX", "....", "...."],
  O: ["XX", "XX"],
  T: [".X.", "XXX", "..."],
  S: [".XX", "XX.", "..."],
  Z: ["XX.", ".XX", "..."],
  J: ["X..", "XXX", "..."],
  L: ["..X", "XXX", "..."],
};
export const colors: Record<Kind, string> = {
  I: "#22d3ee",
  O: "#facc15",
  T: "#a855f7",
  S: "#22c55e",
  Z: "#ef4444",
  J: "#3b82f6",
  L: "#f97316",
};
const kinds = Object.keys(shapes) as Kind[];

const cellsOf = (kind: Kind): Point[] =>
  shapes[kind].flatMap((row, y) => [...row].flatMap((cell, x) => (cell === "X" ? [{ x, y }] : [])));

/** Pieces come in shuffled bags of all seven, so no kind goes missing for long. */
function draw(bag: Kind[], random: () => number): { kind: Kind; bag: Kind[] } {
  const rest = bag.length ? [...bag] : [...kinds];
  if (!bag.length)
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [rest[i], rest[j]] = [rest[j]!, rest[i]!];
    }
  return { kind: rest.shift()!, bag: rest };
}

const spawn = (kind: Kind): Piece => ({
  kind,
  cells: cellsOf(kind),
  size: shapes[kind].length,
  x: 3,
  y: kind === "I" ? -1 : 0,
});

const fits = (board: Tetris["board"], piece: Piece) =>
  piece.cells.every(({ x, y }) => {
    const col = piece.x + x;
    const row = piece.y + y;
    return col >= 0 && col < COLUMNS && row < ROWS && (row < 0 || board[row]![col] === null);
  });

export function newTetris(random = Math.random): Tetris {
  const first = draw([], random);
  const second = draw(first.bag, random);
  return {
    status: "ready",
    board: Array.from({ length: ROWS }, () => Array<Kind | null>(COLUMNS).fill(null)),
    piece: spawn(first.kind),
    next: second.kind,
    bag: second.bag,
    score: 0,
    lines: 0,
    level: 1,
  };
}

/** Milliseconds a piece rests on each row: brisk from the start, with a floor. */
export const gravityMs = (level: number) => Math.max(100, 500 - (level - 1) * 40);

const playing = (game: Tetris): Tetris =>
  game.status === "ready" || game.status === "paused" ? { ...game, status: "playing" } : game;

/** A move or turn also starts a waiting game and resumes a paused one. */
export function move(game: Tetris, dx: number): Tetris {
  const next = playing(game);
  if (next.status !== "playing" || !next.piece) return next;
  const piece = { ...next.piece, x: next.piece.x + dx };
  return fits(next.board, piece) ? { ...next, piece } : next;
}

export function rotate(game: Tetris): Tetris {
  const next = playing(game);
  if (next.status !== "playing" || !next.piece || next.piece.kind === "O") return next;
  const { size } = next.piece;
  const cells = next.piece.cells.map(({ x, y }) => ({ x: size - 1 - y, y: x }));
  // Kicked off a wall or the stack when the turn doesn't fit in place.
  for (const kick of [0, -1, 1, -2, 2]) {
    const piece = { ...next.piece, cells, x: next.piece.x + kick };
    if (fits(next.board, piece)) return { ...next, piece };
  }
  return next;
}

function lock(game: Tetris, random: () => number): Tetris {
  const board = game.board.map((row) => [...row]);
  for (const { x, y } of game.piece!.cells) {
    const row = game.piece!.y + y;
    if (row >= 0) board[row]![game.piece!.x + x] = game.piece!.kind;
  }
  const kept = board.filter((row) => row.some((cell) => cell === null));
  const cleared = ROWS - kept.length;
  while (kept.length < ROWS) kept.unshift(Array<Kind | null>(COLUMNS).fill(null));
  const lines = game.lines + cleared;
  const level = Math.floor(lines / 10) + 1;
  const score = game.score + [0, 100, 300, 500, 800][cleared]! * game.level;
  const drawn = draw(game.bag, random);
  const piece = spawn(game.next);
  const status = fits(kept, piece) ? "playing" : "over";
  return { ...game, board: kept, piece, next: drawn.kind, bag: drawn.bag, lines, level, score, status };
}

/** One row of gravity, or a lock when the piece has landed. */
export function stepTetris(game: Tetris, random = Math.random): Tetris {
  if (game.status !== "playing" || !game.piece) return game;
  const piece = { ...game.piece, y: game.piece.y + 1 };
  return fits(game.board, piece) ? { ...game, piece } : lock(game, random);
}

export function softDrop(game: Tetris, random = Math.random): Tetris {
  const next = playing(game);
  if (next.status !== "playing") return next;
  const dropped = stepTetris(next, random);
  return dropped.piece !== next.piece && dropped.board === next.board
    ? { ...dropped, score: dropped.score + 1 }
    : dropped;
}

const landing = (game: Tetris): Piece | undefined => {
  if (!game.piece) return undefined;
  let piece = game.piece;
  while (fits(game.board, { ...piece, y: piece.y + 1 })) piece = { ...piece, y: piece.y + 1 };
  return piece;
};

export function hardDrop(game: Tetris, random = Math.random): Tetris {
  const next = playing(game);
  if (next.status !== "playing" || !next.piece) return next;
  const landed = landing(next)!;
  return lock({ ...next, piece: landed, score: next.score + (landed.y - next.piece.y) * 2 }, random);
}

/** Enter on the card: starts, pauses, resumes, or begins again after the well fills. */
export function toggleTetris(game: Tetris, random = Math.random): Tetris {
  if (game.status === "over") return { ...newTetris(random), status: "playing" };
  return { ...game, status: game.status === "playing" ? "paused" : "playing" };
}

/** The well on the left, the next piece on the right, and the landing spot as a ghost. */
export function tetrisFrame(game: Tetris): string {
  const cell = 5;
  const left = 1;
  const square = (x: number, y: number, fill: string, opacity = 1) =>
    `<rect x="${(left + x * cell + 0.4).toFixed(1)}" y="${(y * cell + 0.4).toFixed(1)}" width="${cell - 0.8}" height="${
      cell - 0.8
    }" rx="0.8" fill="${fill}" fill-opacity="${opacity}"/>`;
  const stack = game.board.flatMap((row, y) => row.map((kind, x) => (kind ? square(x, y, colors[kind]) : ""))).join("");
  const ghost = landing(game);
  const ghostCells =
    ghost && game.status === "playing"
      ? ghost.cells
          .map(({ x, y }) => (ghost.y + y >= 0 ? square(ghost.x + x, ghost.y + y, colors[ghost.kind], 0.25) : ""))
          .join("")
      : "";
  const piece = game.piece
    ? game.piece.cells
        .map(({ x, y }) =>
          game.piece!.y + y >= 0 ? square(game.piece!.x + x, game.piece!.y + y, colors[game.piece!.kind]) : "",
        )
        .join("")
    : "";
  const preview = cellsOf(game.next)
    .map(({ x, y }) => square(12.4 + x, 1 + y, colors[game.next]))
    .join("");
  const overlay =
    game.status === "over"
      ? `<rect x="${left}" y="0" width="${COLUMNS * cell}" height="100" fill="#000" fill-opacity=".5"/>`
      : game.status === "paused"
        ? `<rect x="${left}" y="0" width="${COLUMNS * cell}" height="100" fill="#000" fill-opacity=".3"/>`
        : "";
  // Level as a column of ticks under the preview, one per level.
  const ticks = Array.from(
    { length: Math.min(10, game.level) },
    (_, i) => `<rect x="66" y="${96 - i * 4}" width="20" height="2" rx="1" fill="#52525b"/>`,
  ).join("");
  return svgDataUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="176" height="176" viewBox="0 0 100 100">` +
      `<rect width="100" height="100" fill="#18181b"/>` +
      `<rect x="${left}" y="0" width="${COLUMNS * cell}" height="${ROWS * cell}" fill="#09090b"/>` +
      stack +
      ghostCells +
      piece +
      preview +
      ticks +
      overlay +
      `</svg>`,
  );
}
