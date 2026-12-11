import { Cache } from "@raycast/api";

const cache = new Cache({ namespace: "widget-games" });

/** The best score kept for a game, and the new best after a run. */
export const bestScore = (game: string) => Number(cache.get(`${game}-best`) ?? 0);
export function keepBest(game: string, score: number): number {
  const best = Math.max(score, bestScore(game));
  cache.set(`${game}-best`, String(best));
  return best;
}
