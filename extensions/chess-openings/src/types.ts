export interface Opening {
  /** Unique id (row order across the TSV files) */
  id: number;
  eco: string;
  /** Standard Lichess opening name */
  name: string;
  /** Raw PGN, e.g. "1. e4 c5 2. Nf3" */
  pgn: string;
  /** Moves in SAN */
  moves: string[];
  /** Normalized move string, e.g. "e4 c5 Nf3", used for move-prefix matching */
  moveKey: string;
}

export interface Position {
  /** FEN of the position (ply 0 is the starting position) */
  fen: string;
  /** Move (SAN) that led to this position; undefined for the starting position */
  san?: string;
  from?: string;
  to?: string;
}

export type BoardTheme = "brown" | "green" | "blue" | "gray";
export type Orientation = "white" | "black";
