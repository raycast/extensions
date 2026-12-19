export function isDataless(stats: { size: number; blocks?: number | null }, platform = process.platform): boolean {
  return platform === "darwin" && stats.size > 0 && stats.blocks === 0;
}
