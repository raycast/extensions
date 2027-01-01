import Fuse from "fuse.js";
import type { Opening } from "../types";
import { pgnToMoves } from "./pgn";

const ECO_FULL = /^[a-e]\d{2}$/i;
// Uppercase letter + digit (B9) is an ECO prefix; lowercase (e4, b3) is treated as a move
const ECO_PREFIX = /^([A-E]\d?|[a-e])$/;
const SAN = /^([KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](x[a-h])?[1-8](=[QRBN])?|O-O(-O)?)[+#]?$/;

let fuse: Fuse<Opening> | null = null;

function getFuse(openings: Opening[]) {
  fuse ??= new Fuse(openings, {
    keys: [
      { name: "name", weight: 0.9 },
      { name: "eco", weight: 0.1 },
    ],
    threshold: 0.35,
    ignoreLocation: true,
    minMatchCharLength: 2,
  });
  return fuse;
}

/** Normalize a move query ("1.e4 c5 2.Nf3" -> ["e4","c5","Nf3"]); returns null if it is not a move list. */
function parseMoveQuery(query: string): string[] | null {
  const tokens = pgnToMoves(query.replace(/(\d+\.+)(?=\S)/g, "$1 ")).map((m) => m.replace(/[!?]/g, ""));
  if (tokens.length === 0) return null;
  if (!tokens.every((t) => SAN.test(t))) return null;
  return tokens;
}

export interface SearchOptions {
  /** Restrict to one ECO volume (A-E); "all" means no restriction */
  category?: string;
  limit?: number;
}

/**
 * Search strategy
 * 1. Empty query: return openings in ECO order
 * 2. Full ECO code (B90): exact match
 * 3. ECO prefix (B / B9): prefix match
 * 4. Moves (1.e4 c5 / e4 c5): exact line first, then openings already reached, then continuations
 * 5. Otherwise: name search - substring hits first, then Fuse fuzzy results
 */
export function searchOpenings(openings: Opening[], rawQuery: string, opts: SearchOptions = {}): Opening[] {
  const { category, limit = 200 } = opts;
  const query = rawQuery.trim();
  const pool = category && category !== "all" ? openings.filter((o) => o.eco.startsWith(category)) : openings;

  if (!query) return pool.slice(0, limit);

  if (ECO_FULL.test(query)) {
    const eco = query.toUpperCase();
    return pool.filter((o) => o.eco === eco).slice(0, limit);
  }

  if (ECO_PREFIX.test(query)) {
    const prefix = query.toUpperCase();
    return pool.filter((o) => o.eco.startsWith(prefix)).slice(0, limit);
  }

  const q = parseMoveQuery(query);
  if (q) {
    const key = q.join(" ");
    const exact = pool.filter((o) => o.moveKey === key);
    // Openings the user has already played into: the longer (more specific), the higher
    const reached = pool
      .filter((o) => o.moves.length < q.length && key.startsWith(o.moveKey + " "))
      .sort((a, b) => b.moves.length - a.moves.length);
    // Continuations that start with the query: the shorter, the higher
    const extended = pool
      .filter((o) => o.moveKey.startsWith(key + " "))
      .sort((a, b) => a.moves.length - b.moves.length || a.id - b.id);
    const merged = [...new Map([...exact, ...reached, ...extended].map((o) => [o.id, o])).values()];
    if (merged.length > 0) return merged.slice(0, limit);
  }

  const lower = query.toLowerCase();
  // Substring hits: the earlier the match position, the higher the rank; ties keep ECO order
  const rank = (o: Opening) => o.name.toLowerCase().indexOf(lower);
  const substr = pool.filter((o) => rank(o) >= 0).sort((x, y) => rank(x) - rank(y) || x.id - y.id);
  const inPool = new Set(pool.map((o) => o.id));
  const fuzzy = getFuse(openings)
    .search(query, { limit })
    .map((r) => r.item)
    .filter((o) => inPool.has(o.id));

  return [...new Map([...substr, ...fuzzy].map((o) => [o.id, o])).values()].slice(0, limit);
}
