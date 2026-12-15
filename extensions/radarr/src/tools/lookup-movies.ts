import { clampLimit, radarrRequest, resolveInstance, truncate } from "@/lib/api/radarr-client";
import type { Movie, MovieLookup } from "@/lib/types/movie";

type Input = {
  /** Movie title to search for on TMDB, optionally followed by the release year (e.g. "Dune 2021"). Also accepts "tmdb:<id>" or "imdb:<id>". */
  query: string;
  /** Maximum number of results to return, between 1 and 25. Defaults to 10. */
  limit?: number;
  /** Name of the Radarr instance to use. Omit to use the active instance from the extension preferences. */
  instance?: string;
};

/**
 * Searches TMDB through Radarr for movies that can be added to the library.
 * Returns the tmdbId required by the add-movie tool and whether each movie is already in the library.
 */
export default async function tool(input: Input) {
  const instance = resolveInstance(input.instance);
  const [results, library] = await Promise.all([
    radarrRequest<MovieLookup[]>(instance, "/movie/lookup", { params: { term: input.query } }),
    radarrRequest<Movie[]>(instance, "/movie"),
  ]);
  const libraryTmdbIds = new Set(library.map(movie => movie.tmdbId));
  const limit = clampLimit(input.limit, 10, 25);

  return {
    instance: instance.name,
    totalResults: results.length,
    results: results.slice(0, limit).map(movie => ({
      tmdbId: movie.tmdbId,
      imdbId: movie.imdbId,
      title: movie.title,
      year: movie.year,
      status: movie.status,
      inLibrary: libraryTmdbIds.has(movie.tmdbId),
      runtimeMinutes: movie.runtime || undefined,
      genres: movie.genres,
      certification: movie.certification,
      studio: movie.studio,
      imdbRating: movie.ratings?.imdb?.value,
      tmdbRating: movie.ratings?.tmdb?.value,
      overview: truncate(movie.overview, 300),
    })),
  };
}
