import { MAX_FEEDS } from "./consts";
import type { Feed } from "./watchlistStore";

// The asset-class prefix ends at the last "." before the "/".
export function displaySymbol(symbol: string) {
  const slash = symbol.indexOf("/");
  const prefixEnd =
    slash === -1 ? symbol.indexOf(".") : symbol.lastIndexOf(".", slash);
  return symbol.slice(prefixEnd + 1);
}

export function searchFeeds(feeds: Feed[], query: string) {
  const search = query.trim().toLowerCase();
  const exact: Feed[] = [];
  const matches: Feed[] = [];
  for (const feed of feeds) {
    const symbol = feed.symbol.toLowerCase();
    if (symbol === search || displaySymbol(symbol).split("/")[0] === search) {
      exact.push(feed);
    } else if (symbol.includes(search)) {
      matches.push(feed);
    }
  }
  return [...exact, ...matches].slice(0, MAX_FEEDS);
}
