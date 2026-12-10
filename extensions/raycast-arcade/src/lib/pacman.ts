import { svgDataUrl } from "./svg";

/**
 * Pac-Man on a 15×15 maze, small enough to read at 44 points, stepped a cell at a time by the widget. Four ghosts with
 * the classic habits: one chases, one aims ahead of you, one wanders, one chases until it gets close. Power pellets
 * make them edible for a while. The tunnel row wraps.
 */
export const TICK_MS = 150;
export const SIZE = 15;
const FRIGHT_TICKS = 40;
const LIVES = 3;

const MAZE = [
  "###############",
  "#o.....#.....o#",
  "#.##.#.#.#.##.#",
  "#....#...#....#",
  "##.#.##-##.#.##",
  " ....#GGG#.... ",
  "##.#.#####.#.##",
  "#......#......#",
  "#.##.#.#.#.##.#",
  "#o...#.P.#...o#",
  "##.#.#####.#.##",
  "#......#......#",
  "#.####.#.####.#",
  "#.............#",
  "###############",
];

export type Point = { x: number; y: number };
export type Direction = "up" | "down" | "left" | "right";
export type Ghost = {
  name: "blinky" | "pinky" | "inky" | "clyde";
  at: Point;
  direction: Direction;
  /** Ticks until it leaves the house; then 0. */
  waiting: number;
  /** Eaten: just eyes, heading home. */
  eaten: boolean;
};
export type Pacman = {
  status: "ready" | "playing" | "paused" | "over";
  pellets: Set<string>;
  power: Set<string>;
  player: Point;
  direction: Direction;
  next: Direction;
  moving: boolean;
  ghosts: Ghost[];
  /** Ticks of fright left, and ghosts eaten during this fright for the doubling score. */
  fright: number;
  frightEaten: number;
  score: number;
  lives: number;
  level: number;
  tick: number;
};

const moves: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const opposite: Record<Direction, Direction> = { up: "down", down: "up", left: "right", right: "left" };
const key = ({ x, y }: Point) => `${x},${y}`;
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const tile = ({ x, y }: Point) => MAZE[y]?.[x] ?? "#";
const DOOR: Point = { x: 7, y: 4 };
const HOUSE: Point[] = [
  { x: 6, y: 5 },
  { x: 7, y: 5 },
  { x: 8, y: 5 },
];
const START: Point = { x: 7, y: 9 };
const CORNERS: Record<Ghost["name"], Point> = {
  blinky: { x: 13, y: 1 },
  pinky: { x: 1, y: 1 },
  inky: { x: 13, y: 13 },
  clyde: { x: 1, y: 13 },
};

/** A step from a cell, wrapping through the tunnel row. */
function stepFrom(at: Point, direction: Direction): Point {
  const { x, y } = moves[direction];
  return { x: (at.x + x + SIZE) % SIZE, y: at.y + y };
}
/** Walkable for the player: pellets, floor, the tunnel; ghosts may also use the door and the house. */
const open = (at: Point, ghost = false) => {
  const t = tile(at);
  return t === "." || t === "o" || t === " " || t === "P" || (ghost && (t === "-" || t === "G"));
};

/** The ghosts at their posts, held back a moment, longer after a lost life. */
function ghosts(breather = 0): Ghost[] {
  return [
    { name: "blinky", at: { x: 7, y: 3 }, direction: "left", waiting: 8 + breather, eaten: false },
    { name: "pinky", at: HOUSE[1]!, direction: "up", waiting: 30 + breather, eaten: false },
    { name: "inky", at: HOUSE[0]!, direction: "up", waiting: 60 + breather, eaten: false },
    { name: "clyde", at: HOUSE[2]!, direction: "up", waiting: 90 + breather, eaten: false },
  ];
}

export function newPacman(): Pacman {
  const pellets = new Set<string>();
  const power = new Set<string>();
  MAZE.forEach((row, y) =>
    [...row].forEach((cell, x) => {
      if (cell === ".") pellets.add(key({ x, y }));
      if (cell === "o") power.add(key({ x, y }));
    }),
  );
  return {
    status: "ready",
    pellets,
    power,
    player: START,
    direction: "left",
    next: "left",
    moving: false,
    ghosts: ghosts(),
    fright: 0,
    frightEaten: 0,
    score: 0,
    lives: LIVES,
    level: 1,
    tick: 0,
  };
}

/** An arrow key: the turn is taken as soon as the maze allows it. It also starts or resumes the game. */
export function turn(game: Pacman, direction: Direction): Pacman {
  const status = game.status === "ready" || game.status === "paused" ? "playing" : game.status;
  return { ...game, next: direction, status };
}

/** Enter: starts, pauses, resumes, or begins again after the last life. */
/** The game as JSON and back: the pellet sets travel as arrays. */
export const serialisePacman = (_key: string, value: unknown) => (value instanceof Set ? [...value] : value);
export function revivePacman(raw: unknown): Pacman {
  const saved = raw as Omit<Pacman, "pellets" | "power"> & { pellets: string[]; power: string[] };
  return { ...saved, pellets: new Set(saved.pellets), power: new Set(saved.power) };
}

export function togglePacman(game: Pacman): Pacman {
  if (game.status === "over") return { ...newPacman(), status: "playing" };
  return { ...game, status: game.status === "playing" ? "paused" : "playing" };
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function moveGhost(ghost: Ghost, game: Pacman, random: () => number): Ghost {
  if (ghost.waiting > 0) return { ...ghost, waiting: ghost.waiting - 1 };
  // Leaving the house: straight to the cell above the door.
  if (HOUSE.some((cell) => same(cell, ghost.at))) {
    if (ghost.eaten) return { ...ghost, eaten: false, waiting: 10 };
    return { ...ghost, at: { x: DOOR.x, y: DOOR.y - 1 }, direction: random() < 0.5 ? "left" : "right" };
  }
  const frightened = game.fright > 0 && !ghost.eaten;
  // Frightened ghosts dawdle: every other tick. The rest are a touch slower than the player: four ticks in five.
  if (frightened && game.tick % 2) return ghost;
  // From the third level on they match it.
  if (!frightened && !ghost.eaten && game.level < 3 && game.tick % 5 === 0) return ghost;
  const options = (Object.keys(moves) as Direction[]).filter(
    (d) => d !== opposite[ghost.direction] && open(stepFrom(ghost.at, d), true),
  );
  // The door is one-way: only eyes go back in.
  const usable = options.filter((d) => ghost.eaten || !same(stepFrom(ghost.at, d), DOOR));
  const choices = usable.length ? usable : [opposite[ghost.direction]];
  let direction: Direction;
  if (frightened || (ghost.name === "inky" && !ghost.eaten)) {
    direction = choices[Math.floor(random() * choices.length)]!;
  } else {
    const ahead = { x: game.player.x + moves[game.direction].x * 4, y: game.player.y + moves[game.direction].y * 4 };
    const target = ghost.eaten
      ? HOUSE[1]!
      : ghost.name === "blinky"
        ? game.player
        : ghost.name === "pinky"
          ? ahead
          : distance(ghost.at, game.player) > 5
            ? game.player
            : CORNERS.clyde;
    direction = choices.reduce((best, d) =>
      distance(stepFrom(ghost.at, d), target) < distance(stepFrom(ghost.at, best), target) ? d : best,
    );
  }
  const at = stepFrom(ghost.at, direction);
  return { ...ghost, at, direction };
}

export function stepPacman(game: Pacman, random = Math.random): Pacman {
  if (game.status !== "playing") return game;
  let next = { ...game, tick: game.tick + 1, fright: Math.max(0, game.fright - 1) };
  if (game.fright === 1) next.frightEaten = 0;
  // The player: take the queued turn if it's open, else keep going, else stop at the wall.
  const wanted = stepFrom(next.player, next.next);
  const ahead = stepFrom(next.player, next.direction);
  const before = next.player;
  if (open(wanted)) next = { ...next, player: wanted, direction: next.next, moving: true };
  else if (open(ahead)) next = { ...next, player: ahead, moving: true };
  else next = { ...next, moving: false };
  const here = key(next.player);
  if (next.pellets.has(here)) {
    const pellets = new Set(next.pellets);
    pellets.delete(here);
    next = { ...next, pellets, score: next.score + 10 };
  }
  if (next.power.has(here)) {
    const power = new Set(next.power);
    power.delete(here);
    next = { ...next, power, score: next.score + 50, fright: FRIGHT_TICKS, frightEaten: 0 };
  }
  // Ghosts, then collisions, counting a swap of cells as a meeting too.
  const previous = next.ghosts;
  next = { ...next, ghosts: next.ghosts.map((ghost) => moveGhost(ghost, next, random)) };
  for (let i = 0; i < next.ghosts.length; i++) {
    const ghost = next.ghosts[i]!;
    const was = previous[i]!;
    const met = same(ghost.at, next.player) || (same(ghost.at, before) && same(was.at, next.player));
    if (!met || ghost.eaten || ghost.waiting > 0) continue;
    if (next.fright > 0) {
      const worth = 200 * 2 ** next.frightEaten;
      const ghostsNow = [...next.ghosts];
      ghostsNow[i] = { ...ghost, eaten: true };
      next = { ...next, ghosts: ghostsNow, score: next.score + worth, frightEaten: next.frightEaten + 1 };
    } else {
      const lives = next.lives - 1;
      return {
        ...next,
        lives,
        status: lives ? "playing" : "over",
        player: START,
        direction: "left",
        next: "left",
        moving: false,
        ghosts: ghosts(15),
        fright: 0,
      };
    }
  }
  if (!next.pellets.size && !next.power.size) {
    const fresh = newPacman();
    return { ...fresh, status: "playing", score: next.score, lives: next.lives, level: next.level + 1 };
  }
  return next;
}

const colors: Record<Ghost["name"], string> = {
  blinky: "#ef4444",
  pinky: "#f9a8d4",
  inky: "#22d3ee",
  clyde: "#fb923c",
};

export function pacmanFrame(game: Pacman): string {
  const cell = 100 / SIZE;
  const centre = ({ x, y }: Point) => ({ cx: x * cell + cell / 2, cy: y * cell + cell / 2 });
  const walls = MAZE.flatMap((row, y) =>
    [...row].map((t, x) =>
      t === "#"
        ? `<rect x="${(x * cell + 0.5).toFixed(2)}" y="${(y * cell + 0.5).toFixed(2)}" width="${(cell - 1).toFixed(
            2,
          )}" height="${(cell - 1).toFixed(2)}" rx="1" fill="#1d4ed8" fill-opacity=".55"/>`
        : "",
    ),
  ).join("");
  const door = `<rect x="${(DOOR.x * cell).toFixed(2)}" y="${(DOOR.y * cell + cell / 2 - 0.6).toFixed(
    2,
  )}" width="${cell.toFixed(2)}" height="1.2" fill="#f9a8d4"/>`;
  const pellets = [...game.pellets]
    .map((k) => {
      const [x, y] = k.split(",").map(Number) as [number, number];
      const { cx, cy } = centre({ x, y });
      return `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r=".8" fill="#fde68a"/>`;
    })
    .join("");
  const power = [...game.power]
    .map((k) => {
      const [x, y] = k.split(",").map(Number) as [number, number];
      const { cx, cy } = centre({ x, y });
      return `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(
        2,
      )}" r="2" fill="#fde68a"><animate attributeName="fill-opacity" values="1;.2;1" dur=".6s" repeatCount="indefinite"/></circle>`;
    })
    .join("");
  const { cx, cy } = centre(game.player);
  const angle = { right: 0, down: 90, left: 180, up: 270 }[game.direction];
  const open = game.moving && game.tick % 2 === 0 ? 35 : 10;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const r = 3;
  const mouth = `<path d="M${cx.toFixed(2)} ${cy.toFixed(2)} L${(cx + r * Math.cos(rad(-open))).toFixed(2)} ${(
    cy +
    r * Math.sin(rad(-open))
  ).toFixed(2)} A${r} ${r} 0 1 1 ${(cx + r * Math.cos(rad(open))).toFixed(2)} ${(cy + r * Math.sin(rad(open))).toFixed(
    2,
  )} Z" fill="#facc15" transform="rotate(${angle} ${cx.toFixed(2)} ${cy.toFixed(2)})"/>`;
  const player =
    game.status === "over"
      ? `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r}" fill="#facc15" fill-opacity=".4"/>`
      : mouth;
  const ghostMarks = game.ghosts
    .map((ghost) => {
      const { cx, cy } = centre(ghost.at);
      const look = moves[ghost.direction];
      const eyes =
        `<circle cx="${(cx - 1.1).toFixed(2)}" cy="${(cy - 0.6).toFixed(2)}" r=".9" fill="#fff"/><circle cx="${(
          cx + 1.1
        ).toFixed(2)}" cy="${(cy - 0.6).toFixed(2)}" r=".9" fill="#fff"/>` +
        `<circle cx="${(cx - 1.1 + look.x * 0.4).toFixed(2)}" cy="${(cy - 0.6 + look.y * 0.4).toFixed(
          2,
        )}" r=".45" fill="#1e3a8a"/><circle cx="${(cx + 1.1 + look.x * 0.4).toFixed(2)}" cy="${(
          cy -
          0.6 +
          look.y * 0.4
        ).toFixed(2)}" r=".45" fill="#1e3a8a"/>`;
      if (ghost.eaten) return eyes;
      const frightened = game.fright > 0;
      const flashing = frightened && game.fright < 10 && game.tick % 2 === 0;
      const fill = frightened ? (flashing ? "#e5e7eb" : "#2563eb") : colors[ghost.name];
      const body = `<path d="M${(cx - 3).toFixed(2)} ${(cy + 3).toFixed(
        2,
      )} v-3 a3 3 0 0 1 6 0 v3 l-1 -1 l-1 1 l-1 -1 l-1 1 l-1 -1 l-1 1 z" fill="${fill}"/>`;
      return (
        body +
        (frightened
          ? `<circle cx="${(cx - 1.1).toFixed(2)}" cy="${(cy - 0.6).toFixed(2)}" r=".7" fill="#fff"/><circle cx="${(
              cx + 1.1
            ).toFixed(2)}" cy="${(cy - 0.6).toFixed(2)}" r=".7" fill="#fff"/>`
          : eyes)
      );
    })
    .join("");
  const overlay =
    game.status === "over"
      ? `<rect width="100" height="100" fill="#000" fill-opacity=".45"/>`
      : game.status === "paused"
        ? `<rect width="100" height="100" fill="#000" fill-opacity=".25"/>`
        : "";
  return svgDataUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="176" height="176" viewBox="0 0 100 100">` +
      `<rect width="100" height="100" fill="#09090b"/>` +
      walls +
      door +
      pellets +
      power +
      ghostMarks +
      player +
      overlay +
      `</svg>`,
  );
}

/** For tests: whether every pellet can be reached from the start. */
export function reachablePellets(): { reachable: number; total: number } {
  const game = newPacman();
  const seen = new Set<string>([key(START)]);
  const queue = [START];
  while (queue.length) {
    const at = queue.shift()!;
    for (const d of Object.keys(moves) as Direction[]) {
      const to = stepFrom(at, d);
      if (open(to) && !seen.has(key(to))) {
        seen.add(key(to));
        queue.push(to);
      }
    }
  }
  const all = [...game.pellets, ...game.power];
  return { reachable: all.filter((k) => seen.has(k)).length, total: all.length };
}
