import { svgDataUrl } from "./svg";

/** Snake on a 12×12 grid, stepped five times a second by the widget. */
export const TICK_MS = 200;
export const SIZE = 12;

export type Point = { x: number; y: number };
export type Direction = "up" | "down" | "left" | "right";
export type Snake = {
  status: "ready" | "playing" | "paused" | "over" | "won";
  body: Point[];
  direction: Direction;
  /** The direction asked for since the last step, applied on the next one so a quick double turn can't reverse. */
  next: Direction;
  food: Point;
  score: number;
};

const moves: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const opposite: Record<Direction, Direction> = { up: "down", down: "up", left: "right", right: "left" };

/** A free cell for the food, or none when the snake fills the board. */
function placeFood(body: Point[], random: () => number): Point | undefined {
  const taken = new Set(body.map((p) => p.y * SIZE + p.x));
  const free: Point[] = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!taken.has(y * SIZE + x)) free.push({ x, y });
  return free[Math.min(free.length - 1, Math.floor(random() * free.length))];
}

export function newSnake(random = Math.random): Snake {
  const body = [
    { x: 5, y: 6 },
    { x: 4, y: 6 },
    { x: 3, y: 6 },
  ];
  return { status: "ready", body, direction: "right", next: "right", food: placeFood(body, random)!, score: 0 };
}

export function turn(game: Snake, direction: Direction): Snake {
  if (direction === opposite[game.direction]) return game;
  // Steering also starts or resumes the game, so the first arrow key is enough.
  const status = game.status === "ready" || game.status === "paused" ? "playing" : game.status;
  return { ...game, next: direction, status };
}

/** Enter: starts, pauses, resumes, or begins again after a crash. */
export function toggleSnake(game: Snake): Snake {
  if (game.status === "over" || game.status === "won") return { ...newSnake(), status: "playing" };
  return { ...game, status: game.status === "playing" ? "paused" : "playing" };
}

export function stepSnake(game: Snake, random = Math.random): Snake {
  if (game.status !== "playing") return game;
  const direction = game.next;
  const head = game.body[0]!;
  const move = moves[direction];
  const to = { x: head.x + move.x, y: head.y + move.y };
  const eats = to.x === game.food.x && to.y === game.food.y;
  const body = [to, ...game.body.slice(0, eats ? game.body.length : -1)];
  const hitsWall = to.x < 0 || to.y < 0 || to.x >= SIZE || to.y >= SIZE;
  const hitsSelf = game.body.slice(0, eats ? undefined : -1).some((p) => p.x === to.x && p.y === to.y);
  if (hitsWall || hitsSelf) return { ...game, direction, status: "over" };
  const food = eats ? placeFood(body, random) : game.food;
  return {
    ...game,
    direction,
    body,
    score: game.score + (eats ? 1 : 0),
    food: food ?? game.food,
    status: food ? "playing" : "won",
  };
}

export function snakeFrame(game: Snake): string {
  const cell = 100 / SIZE;
  const square = (p: Point, fill: string, inset = 0.6) =>
    `<rect x="${(p.x * cell + inset).toFixed(1)}" y="${(p.y * cell + inset).toFixed(1)}" width="${(
      cell -
      inset * 2
    ).toFixed(1)}" height="${(cell - inset * 2).toFixed(1)}" rx="1.5" fill="${fill}"/>`;
  const body = game.body.map((p, index) => square(p, index === 0 ? "#86efac" : "#22c55e")).join("");
  const food = `<circle cx="${(game.food.x * cell + cell / 2).toFixed(1)}" cy="${(
    game.food.y * cell +
    cell / 2
  ).toFixed(1)}" r="${(cell / 2 - 1.2).toFixed(1)}" fill="#ef4444"/>`;
  const overlay =
    game.status === "over" || game.status === "won"
      ? `<rect width="100" height="100" fill="#000" fill-opacity=".45"/>`
      : game.status === "paused"
        ? `<rect width="100" height="100" fill="#000" fill-opacity=".25"/>`
        : "";
  return svgDataUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="176" height="176" viewBox="0 0 100 100">` +
      `<rect width="100" height="100" fill="#1c1c1e"/>` +
      body +
      food +
      overlay +
      `</svg>`,
  );
}
