import { Chess } from "chess.js";
import type { Position } from "../types";

/** Replay a SAN move list into positions (starting position included); stops at the first illegal move. */
export function buildPositions(moves: string[]): Position[] {
  const chess = new Chess();
  const positions: Position[] = [{ fen: chess.fen() }];
  for (const san of moves) {
    try {
      const m = chess.move(san);
      positions.push({ fen: chess.fen(), san: m.san, from: m.from, to: m.to });
    } catch {
      break;
    }
  }
  return positions;
}

/** Standard notation for move number `ply`, e.g. "1. e4" or "1... c5". */
export function plyLabel(moves: string[], ply: number): string {
  if (ply <= 0) return "Starting position";
  const n = Math.ceil(ply / 2);
  return `${n}${ply % 2 === 1 ? "." : "..."} ${moves[ply - 1]}`;
}
