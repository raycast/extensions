import { environment } from "@raycast/api";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Opening } from "../types";
import { pgnToMoves } from "./pgn";

let cache: Opening[] | null = null;

/** Load and parse assets/eco/{a..e}.tsv once, then serve from memory. */
export function loadOpenings(): Opening[] {
  if (cache) return cache;

  const list: Opening[] = [];
  let id = 0;
  for (const letter of ["a", "b", "c", "d", "e"]) {
    const text = readFileSync(join(environment.assetsPath, "eco", `${letter}.tsv`), "utf8");
    const lines = text.split(/\r?\n/);
    // Skip the header row
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      const [eco, name, pgn] = line.split("\t");
      if (!eco || !name || !pgn) continue;
      const moves = pgnToMoves(pgn);
      list.push({ id: id++, eco, name, pgn, moves, moveKey: moves.join(" ") });
    }
  }
  cache = list;
  return list;
}
