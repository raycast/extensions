import { LocalStorage } from "@raycast/api";
import type { MovieLookup } from "@/lib/types/movie";

export const LAST_ADD_MOVIE_OPTIONS_KEY = "last-add-movie-options";

export interface RememberedAddMovieOptions {
  monitored: boolean;
  searchOnAdd: boolean;
  qualityProfileName: string;
}

export async function loadRememberedAddMovieOptions(): Promise<RememberedAddMovieOptions | null> {
  const saved = await LocalStorage.getItem<string>(LAST_ADD_MOVIE_OPTIONS_KEY);
  if (!saved) return null;

  try {
    return JSON.parse(saved) as RememberedAddMovieOptions;
  } catch {
    return null;
  }
}

export interface AddMovieSettings {
  qualityProfileId: number;
  rootFolderPath: string;
  monitored: boolean;
  searchForMovie: boolean;
  tags?: number[];
}

/** Builds the POST /api/v3/movie body shared by the Search Movies form and the add-movie AI tool. */
export function buildAddMoviePayload(movie: MovieLookup, settings: AddMovieSettings) {
  return {
    title: movie.title,
    originalTitle: movie.originalTitle,
    sortTitle: movie.sortTitle,
    status: movie.status,
    overview: movie.overview,
    inCinemas: movie.inCinemas,
    images: movie.images,
    website: movie.website,
    year: movie.year,
    runtime: movie.runtime,
    imdbId: movie.imdbId,
    tmdbId: movie.tmdbId,
    genres: movie.genres,
    ratings: movie.ratings,
    qualityProfileId: settings.qualityProfileId,
    rootFolderPath: settings.rootFolderPath,
    monitored: settings.monitored,
    tags: settings.tags ?? [],
    addOptions: {
      searchForMovie: settings.searchForMovie,
    },
  };
}
