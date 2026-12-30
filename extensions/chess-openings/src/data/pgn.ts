/** PGN to a SAN array (move numbers stripped). */
export function pgnToMoves(pgn: string): string[] {
  return pgn
    .replace(/\d+\.(\.\.)?/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}
