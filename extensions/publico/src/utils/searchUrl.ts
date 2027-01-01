/**
 * The search page on publico.pt, for when no topic matches. It only ever
 * opens in the browser: robots.txt disallows it for automated reading.
 */
export function publicoSearchUrl(searchText: string): string {
  return `https://www.publico.pt/pesquisa?query=${encodeURIComponent(searchText)}`;
}
