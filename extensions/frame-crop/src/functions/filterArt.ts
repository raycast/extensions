import { Artwork } from "../types";

export const ALL_ART = "all";

// Ignores case and accents, so "cezanne" finds "Cézanne".
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

// `filter` is ALL_ART, or a field and value such as "source:unsplash" or "quality:4K".
export const filterArt = (artworks: Artwork[], searchText: string, filter: string) => {
  const words = normalize(searchText).split(/\s+/).filter(Boolean);

  return artworks.filter((artwork) => {
    const title = normalize(artwork.username);
    const matchesFilter = [ALL_ART, `source:${artwork.source}`, `quality:${artwork.quality}`].includes(filter);
    return matchesFilter && words.every((word) => title.includes(word));
  });
};
