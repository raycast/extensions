import { svgDataUrl } from "./svg";

/**
 * Flappy in a 100×100 world, stepped ten times a second by the widget. The bird sits at `BIRD_X`; pipes scroll past
 * it. Each frame is drawn into a small SVG for the card's picture.
 */
export const TICK_MS = 100;
const BIRD_X = 25;
const BIRD_R = 4;
const GRAVITY = 1.2;
const FLAP = -4.8;
const PIPE_W = 12;
const GAP = 17;
const SPEED = 3;
const SPAWN_EVERY = 22;
const GROUND = 92;

export type Pipe = { x: number; gap: number; passed: boolean };
export type Flappy = {
  status: "ready" | "playing" | "over";
  y: number;
  vy: number;
  pipes: Pipe[];
  tick: number;
  score: number;
};

export const newFlappy = (): Flappy => ({ status: "ready", y: 46, vy: 0, pipes: [], tick: 0, score: 0 });

/** Enter: starts from ready, flaps while playing, and starts a new game after a crash. */
export function flap(game: Flappy): Flappy {
  if (game.status === "over") return { ...newFlappy(), status: "playing", vy: FLAP };
  return { ...game, status: "playing", vy: FLAP };
}

export function stepFlappy(game: Flappy, random = Math.random): Flappy {
  if (game.status !== "playing") return game;
  const vy = game.vy + GRAVITY;
  const y = game.y + vy;
  const tick = game.tick + 1;
  let score = game.score;
  const pipes = game.pipes
    .map((pipe) => ({ ...pipe, x: pipe.x - SPEED }))
    .filter((pipe) => pipe.x + PIPE_W > -2)
    .map((pipe) => {
      if (!pipe.passed && pipe.x + PIPE_W < BIRD_X - BIRD_R) {
        score += 1;
        return { ...pipe, passed: true };
      }
      return pipe;
    });
  if (tick % SPAWN_EVERY === 0) pipes.push({ x: 104, gap: 30 + random() * 40, passed: false });
  const hitsGround = y + BIRD_R >= GROUND || y - BIRD_R <= 0;
  const hitsPipe = pipes.some(
    (pipe) =>
      BIRD_X + BIRD_R > pipe.x &&
      BIRD_X - BIRD_R < pipe.x + PIPE_W &&
      (y - BIRD_R < pipe.gap - GAP || y + BIRD_R > pipe.gap + GAP),
  );
  return { ...game, y, vy, tick, score, pipes, status: hitsGround || hitsPipe ? "over" : "playing" };
}

export function flappyFrame(game: Flappy): string {
  const pipes = game.pipes
    .map(
      (pipe) =>
        `<rect x="${pipe.x.toFixed(1)}" y="0" width="${PIPE_W}" height="${(pipe.gap - GAP).toFixed(
          1,
        )}" fill="#22c55e"/>` +
        `<rect x="${pipe.x.toFixed(1)}" y="${(pipe.gap + GAP).toFixed(1)}" width="${PIPE_W}" height="${(
          GROUND -
          pipe.gap -
          GAP
        ).toFixed(1)}" fill="#22c55e"/>`,
    )
    .join("");
  const tilt = Math.max(-25, Math.min(60, game.vy * 8));
  const bird =
    `<g transform="rotate(${tilt.toFixed(0)} ${BIRD_X} ${game.y.toFixed(1)})">` +
    `<circle cx="${BIRD_X}" cy="${game.y.toFixed(1)}" r="${BIRD_R}" fill="#facc15"/>` +
    `<circle cx="${BIRD_X + 1.6}" cy="${(game.y - 1.2).toFixed(1)}" r="1" fill="#1c1c1e"/>` +
    `<path d="M${BIRD_X + 3.5} ${game.y.toFixed(1)} l3 1 l-3 1z" fill="#f97316"/>` +
    `</g>`;
  const overlay =
    game.status === "over" ? `<rect x="0" y="0" width="100" height="100" fill="#000" fill-opacity=".35"/>` : "";
  return svgDataUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="176" height="176" viewBox="0 0 100 100">` +
      `<rect width="100" height="100" fill="#7dd3fc"/>` +
      pipes +
      `<rect x="0" y="${GROUND}" width="100" height="${100 - GROUND}" fill="#a16207"/>` +
      bird +
      overlay +
      `</svg>`,
  );
}
