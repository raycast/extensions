import { getPreferenceValues } from "@raycast/api";
import type {
  CheckResult,
  MarkWatchedResponse,
  MoodResponse,
  MovieDetails,
  Preferences,
  RatingResponse,
  SearchResponse,
  WatchlistListResponse,
  WatchlistResponse,
} from "./types";

const DEFAULT_BASE_URL = "https://hardy-avocet-585.convex.site";

function getConfig(): { apiKey: string; baseUrl: string } {
  const prefs = getPreferenceValues<Preferences>();
  const rawUrl = prefs.convexUrl?.trim() || DEFAULT_BASE_URL;
  const baseUrl = rawUrl.replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error("API Base URL must be a valid https:// URL");
  }
  const isLocalHttp =
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
  if (parsed.protocol !== "https:" && !isLocalHttp) {
    throw new Error("API Base URL must use https://");
  }
  return {
    apiKey: prefs.apiKey.trim(),
    baseUrl,
  };
}

async function fetchApi<T>(
  endpoint: string,
  body: Record<string, unknown>,
): Promise<T> {
  const { apiKey, baseUrl } = getConfig();
  const url = `${baseUrl}${endpoint}`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": apiKey,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const message =
      (errorData as { error?: string }).error || `HTTP ${response.status}`;
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

async function fetchApiGet<T>(endpoint: string): Promise<T> {
  const { apiKey, baseUrl } = getConfig();
  const url = `${baseUrl}${endpoint}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      "X-API-Key": apiKey,
    },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const message =
      (errorData as { error?: string }).error || `HTTP ${response.status}`;
    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export async function searchMovies(
  query: string,
  limit = 10,
): Promise<SearchResponse> {
  return fetchApi<SearchResponse>("/api/search", { query, limit });
}

export async function checkMovie(params: {
  title: string;
  year?: number;
  tmdbId?: number;
  type?: "movie" | "series";
  movieId?: string;
}): Promise<CheckResult> {
  return fetchApi<CheckResult>("/api/check", params);
}

export async function getMoodRecommendations(
  mood: string,
  count = 5,
): Promise<MoodResponse> {
  return fetchApi<MoodResponse>("/api/mood", { mood, count });
}

export async function addToWatchlist(params: {
  movieId?: string;
  title: string;
  year?: number;
  type?: string;
  reason?: string;
  matchScore?: number;
  posterUrl?: string;
}): Promise<WatchlistResponse> {
  return fetchApi<WatchlistResponse>("/api/watchlist", params);
}

export async function rateMovie(params: {
  movieId?: string;
  title: string;
  year?: number;
  type?: string;
  rating: number;
  posterUrl?: string;
}): Promise<RatingResponse> {
  return fetchApi<RatingResponse>("/api/rate", params);
}

export async function getMovieDetails(params: {
  title: string;
  year?: number;
  type?: string;
}): Promise<MovieDetails> {
  return fetchApi<MovieDetails>("/api/details", params);
}

export async function getWatchlist(): Promise<WatchlistListResponse> {
  return fetchApiGet<WatchlistListResponse>("/api/watchlist/list");
}

export async function removeFromWatchlist(params: {
  title: string;
  movieId?: string;
  year?: number;
  type?: string;
}): Promise<WatchlistResponse> {
  return fetchApi<WatchlistResponse>("/api/watchlist/remove", params);
}

export async function markAsWatched(params: {
  movieId?: string;
  title: string;
  year?: number;
  type?: string;
  rating: number;
  posterUrl?: string;
}): Promise<MarkWatchedResponse> {
  return fetchApi<MarkWatchedResponse>("/api/mark-watched", params);
}
