/**
 * Splits typed text into the letter tiles it spells. A tile can hold a letter
 * with its vowel sign, so the end of the text may be only the start of a tile:
 * `pending`. Null when the tiles can't spell the text.
 */
export function matchLetterTiles(
  text: string,
  options: readonly string[],
): { tiles: string[]; pending: string } | null {
  const pool = [...options];
  const tiles: string[] = [];
  let pending = "";
  const take = () => {
    const index = pool.indexOf(pending);
    if (index === -1) return false;
    pool.splice(index, 1);
    tiles.push(pending);
    pending = "";
    return true;
  };
  for (const char of text) {
    const starts = () => pool.some((tile) => tile.startsWith(pending + char));
    if (!starts() && !(pending && take() && starts())) return null;
    pending += char;
  }
  if (pending) take();
  return { tiles, pending };
}
