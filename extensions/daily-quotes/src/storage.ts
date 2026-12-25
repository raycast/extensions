import { LocalStorage } from "@raycast/api";
import { anotherQuote, currentQuote, localDay, type Quote } from "./quotes";

const currentKey = "current-quote";
const favoritePrefix = "favorite:";

type Favorite = Quote & { savedAt: number };

export async function readQuote(): Promise<Quote> {
  const stored = await LocalStorage.getItem<string>(currentKey);
  return currentQuote(localDay(), stored);
}

export async function pickAnotherQuote(): Promise<Quote> {
  const stored = await LocalStorage.getItem<string>(currentKey);
  const day = localDay();
  const quote = anotherQuote(day, currentQuote(day, stored));
  await LocalStorage.setItem(currentKey, `${day}:${quote.id}`);
  return quote;
}

export async function isFavorite(quote: Quote): Promise<boolean> {
  return (await LocalStorage.getItem(favoritePrefix + quote.id)) !== undefined;
}

export async function saveFavorite(quote: Quote): Promise<void> {
  if (await isFavorite(quote)) return;
  const favorite: Favorite = { ...quote, savedAt: Date.now() };
  await LocalStorage.setItem(favoritePrefix + quote.id, JSON.stringify(favorite));
}

export async function removeFavorite(quote: Quote): Promise<void> {
  await LocalStorage.removeItem(favoritePrefix + quote.id);
}

export async function readFavorites(): Promise<Favorite[]> {
  const items = await LocalStorage.allItems<Record<string, string>>();
  const favorites: Favorite[] = [];
  for (const [key, value] of Object.entries(items)) {
    if (!key.startsWith(favoritePrefix)) continue;
    try {
      const quote: Partial<Favorite> | null = JSON.parse(value);
      if (
        quote &&
        typeof quote.id === "string" &&
        key === favoritePrefix + quote.id &&
        typeof quote.text === "string" &&
        typeof quote.author === "string" &&
        typeof quote.savedAt === "number"
      ) {
        favorites.push(quote as Favorite);
      }
    } catch {
      // A damaged record should not prevent the rest of the favorites from opening.
    }
  }
  return favorites.sort((a, b) => b.savedAt - a.savedAt);
}
