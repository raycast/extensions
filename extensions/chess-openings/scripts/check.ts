// Self-check script: npm run check
// Verifies that every PGN replays with chess.js, renders a board, and runs search smoke tests.
import { readFileSync } from "node:fs";
import { buildPositions } from "../src/chess/replay";
import { renderBoardSvg } from "../src/chess/board-svg";
import { pgnToMoves } from "../src/data/pgn";
import { searchOpenings } from "../src/data/search";
import type { Opening } from "../src/types";

const list: Opening[] = [];
for (const l of "abcde") {
  const lines = readFileSync(`assets/eco/${l}.tsv`, "utf8").split(/\r?\n/).slice(1);
  for (const line of lines) {
    if (!line.trim()) continue;
    const [eco, name, pgn] = line.split("\t");
    const moves = pgnToMoves(pgn);
    list.push({ id: list.length, eco, name, pgn, moves, moveKey: moves.join(" ") });
  }
}
console.log(`${list.length} openings loaded`);

let bad = 0;
for (const o of list) {
  if (buildPositions(o.moves).length !== o.moves.length + 1) {
    bad++;
    console.log("Illegal PGN:", o.eco, o.name, o.pgn);
  }
}
console.log(`PGN replay failures: ${bad}`);
console.log(`Sample SVG length: ${renderBoardSvg(buildPositions(["e4", "c5"]).at(-1)!).length}`);

console.log("\n--- Search smoke tests ---");
for (const q of ["B90", "B9", "Najdorf", "sicilian", "1.e4 c5 2.Nf3", "e4 e5 Nf3 Nc6 Bb5", "d4 d5 c4", "Bird", "ruy"]) {
  const r = searchOpenings(list, q, { limit: 5 });
  console.log(
    `[${q}] ->`,
    r.length,
    r
      .slice(0, 3)
      .map((o) => `${o.eco} ${o.name}`)
      .join(" | "),
  );
}
