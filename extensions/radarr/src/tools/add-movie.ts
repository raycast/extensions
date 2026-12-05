import { Tool } from "@raycast/api";
import { radarrRequest, resolveInstance } from "@/lib/api/radarr-client";
import type { RadarrInstance } from "@/lib/types/config";
import type { Movie, MovieLookup } from "@/lib/types/movie";
import { buildAddMoviePayload, loadRememberedAddMovieOptions } from "@/lib/utils/add-movie-options";

type Input = {
  /** TMDB id of the movie to add. Get it from the lookup-movies tool. */
  tmdbId: number;
  /** Name of the quality profile to use (e.g. "HD-1080p"). Omit to use the last profile used in the extension, or the first profile. */
  qualityProfile?: string;
  /** Root folder path where the movie will be stored. Omit to use the first root folder configured in Radarr. */
  rootFolder?: string;
  /** Whether Radarr should monitor the movie. Omit to reuse the last choice made in the extension (defaults to true). */
  monitored?: boolean;
  /** Whether Radarr should immediately search for a release. Omit to reuse the last choice made in the extension (defaults to true). */
  searchForMovie?: boolean;
  /** Name of the Radarr instance to use. Omit to use the active instance from the extension preferences. */
  instance?: string;
};

interface AddMoviePlan {
  instance: RadarrInstance;
  movie: MovieLookup;
  qualityProfile: { id: number; name: string };
  rootFolderPath: string;
  monitored: boolean;
  searchForMovie: boolean;
}

function findByName<T>(items: T[], getName: (item: T) => string, requested: string | undefined): T | undefined {
  const wanted = requested?.trim().toLowerCase();
  if (!wanted) return undefined;
  return items.find(item => getName(item).trim().toLowerCase() === wanted);
}

/**
 * Resolves the movie, quality profile, root folder and options to use.
 * Raycast runs the confirmation and the tool separately, so this runs once for each.
 */
async function prepareAddMovie(input: Input): Promise<AddMoviePlan> {
  const instance = resolveInstance(input.instance);

  const [movie, existing, profiles, rootFolders, remembered] = await Promise.all([
    radarrRequest<MovieLookup>(instance, "/movie/lookup/tmdb", { params: { tmdbId: input.tmdbId } }),
    radarrRequest<Movie[]>(instance, "/movie", { params: { tmdbId: input.tmdbId } }),
    radarrRequest<Array<{ id: number; name: string }>>(instance, "/qualityprofile"),
    radarrRequest<Array<{ id: number; path: string }>>(instance, "/rootfolder"),
    loadRememberedAddMovieOptions(),
  ]);

  if (existing.some(movie => movie.tmdbId === input.tmdbId)) {
    throw new Error(`"${movie.title} (${movie.year})" is already in the library of "${instance.name}".`);
  }

  if (profiles.length === 0) throw new Error(`No quality profiles are configured in "${instance.name}".`);
  if (rootFolders.length === 0) throw new Error(`No root folders are configured in "${instance.name}".`);

  let qualityProfile = profiles[0];
  if (input.qualityProfile?.trim()) {
    const requested = findByName(profiles, profile => profile.name, input.qualityProfile);
    if (!requested) {
      const available = profiles.map(profile => `"${profile.name}"`).join(", ");
      throw new Error(`Unknown quality profile "${input.qualityProfile}". Available profiles: ${available}`);
    }
    qualityProfile = requested;
  } else {
    qualityProfile = findByName(profiles, profile => profile.name, remembered?.qualityProfileName) ?? qualityProfile;
  }

  let rootFolderPath = rootFolders[0].path;
  if (input.rootFolder?.trim()) {
    const requested = findByName(
      rootFolders,
      folder => folder.path.replace(/[/\\]+$/, ""),
      input.rootFolder.replace(/[/\\]+$/, ""),
    );
    if (!requested) {
      const available = rootFolders.map(folder => `"${folder.path}"`).join(", ");
      throw new Error(`Unknown root folder "${input.rootFolder}". Available root folders: ${available}`);
    }
    rootFolderPath = requested.path;
  }

  return {
    instance,
    movie,
    qualityProfile,
    rootFolderPath,
    monitored: input.monitored ?? remembered?.monitored ?? true,
    searchForMovie: input.searchForMovie ?? remembered?.searchOnAdd ?? true,
  };
}

export const confirmation: Tool.Confirmation<Input> = async input => {
  const plan = await prepareAddMovie(input);

  return {
    message: `Add "${plan.movie.title} (${plan.movie.year})" to ${plan.instance.name}?`,
    info: [
      { name: "Movie", value: `${plan.movie.title} (${plan.movie.year})` },
      { name: "Instance", value: plan.instance.name },
      { name: "Quality Profile", value: plan.qualityProfile.name },
      { name: "Root Folder", value: plan.rootFolderPath },
      { name: "Monitored", value: plan.monitored ? "Yes" : "No" },
      { name: "Search Immediately", value: plan.searchForMovie ? "Yes" : "No" },
    ],
  };
};

/**
 * Adds a movie to the Radarr library by its TMDB id. Always look the movie up first with lookup-movies to get the tmdbId.
 */
export default async function tool(input: Input) {
  const { instance, movie, qualityProfile, rootFolderPath, monitored, searchForMovie } = await prepareAddMovie(input);

  const added = await radarrRequest<Movie>(instance, "/movie", {
    method: "POST",
    body: buildAddMoviePayload(movie, {
      qualityProfileId: qualityProfile.id,
      rootFolderPath,
      monitored,
      searchForMovie,
    }),
  });

  return {
    instance: instance.name,
    id: added.id,
    title: added.title,
    year: added.year,
    qualityProfile: qualityProfile.name,
    path: added.path ?? rootFolderPath,
    monitored,
    searchStarted: searchForMovie,
  };
}
