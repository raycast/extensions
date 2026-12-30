import { clampLimit, radarrRequest, resolveInstance, toMovieSummary, toSearchWords } from "@/lib/api/radarr-client";
import type { Movie } from "@/lib/types/movie";

type Input = {
  /** Optional text matched against the movie title, original title and release year (e.g. "dune 2021"). Case, accents and punctuation are ignored and every word must match. Leave empty to list the whole library. */
  query?: string;
  /** Only return monitored (true) or unmonitored (false) movies. Omit to include both. */
  monitored?: boolean;
  /** Only return movies that have a downloaded file (true) or that are missing their file (false). Omit to include both. */
  downloaded?: boolean;
  /** Maximum number of movies to return, between 1 and 200. Defaults to 50. */
  limit?: number;
  /** Name of the Radarr instance to use. Omit to use the active instance from the extension preferences. */
  instance?: string;
};

/**
 * Lists movies already in the Radarr library, with optional filters.
 * Use it to check whether a movie is in the library, whether it is downloaded or monitored, or to browse the collection.
 */
export default async function tool(input: Input) {
  const instance = resolveInstance(input.instance);
  const movies = await radarrRequest<Movie[]>(instance, "/movie");
  const queryWords = toSearchWords(input.query ?? "");
  const hasQuery = Boolean(input.query?.trim());

  const matches = movies
    .filter(movie => {
      if (input.monitored !== undefined && movie.monitored !== input.monitored) return false;
      if (input.downloaded !== undefined && movie.hasFile !== input.downloaded) return false;
      if (!hasQuery) return true;
      if (queryWords.length === 0) return false;
      const haystack = toSearchWords(`${movie.title} ${movie.originalTitle ?? ""} ${movie.year}`).join("");
      return queryWords.every(word => haystack.includes(word));
    })
    .sort((a, b) => a.sortTitle.localeCompare(b.sortTitle));

  const limit = clampLimit(input.limit, 50, 200);

  return {
    instance: instance.name,
    librarySize: movies.length,
    totalMatches: matches.length,
    returned: Math.min(limit, matches.length),
    movies: matches.slice(0, limit).map(toMovieSummary),
  };
}
