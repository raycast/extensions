import { clampLimit, radarrRequest, resolveInstance, toMovieSummary } from "@/lib/api/radarr-client";
import type { Movie } from "@/lib/types/movie";
import { getMissingMovieAvailability } from "@/lib/utils/formatting";

type Input = {
  /** Maximum number of movies to return, between 1 and 100. Defaults to 25. */
  limit?: number;
  /** Name of the Radarr instance to use. Omit to use the active instance from the extension preferences. */
  instance?: string;
};

/**
 * Lists wanted movies: monitored movies without a downloaded file.
 * Each movie has an availability: "missing" (released, should be downloaded), "upcoming" (release date in the future) or "notReleased" (no release date yet).
 */
export default async function tool(input: Input) {
  const instance = resolveInstance(input.instance);
  const limit = clampLimit(input.limit, 25, 100);
  const missing = await radarrRequest<{ totalRecords: number; records: Movie[] }>(instance, "/wanted/missing", {
    params: { page: 1, pageSize: limit },
  });

  return {
    instance: instance.name,
    totalMissing: missing.totalRecords,
    returned: missing.records.length,
    movies: missing.records.map(movie => ({
      ...toMovieSummary(movie),
      availability: getMissingMovieAvailability(movie),
    })),
  };
}
