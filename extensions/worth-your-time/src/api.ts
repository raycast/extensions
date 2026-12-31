import { getPreferenceValues } from "@raycast/api";
import type {
  CheckResult,
  MarkWatchedResponse,
  MoodResponse,
  MovieDetails,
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

function errorMessage(status: number, serverMessage: string): string {
  if (status === 401 || status === 403) return "Your API key didn't work.";
  if (status === 429) {
    return "Too many requests. Wait a moment and try again.";
  }
  if (serverMessage.startsWith("User profile not found")) {
    return "Set up your taste profile at worthyourtime.xyz first.";
  }
  if (status === 409) {
    return "More than one title matches. Make the change at worthyourtime.xyz.";
  }
  if (status >= 500) return "Something went wrong on our end. Try again.";
  return "That didn't work. Try again.";
}

async function request<T>(endpoint: string, init: RequestInit): Promise<T> {
  const { apiKey, baseUrl } = getConfig();

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${endpoint}`, {
      ...init,
      headers: { ...init.headers, "X-API-Key": apiKey },
    });
  } catch {
    throw new Error("Can't connect. Check your connection and try again.");
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const serverMessage = (errorData as { error?: string }).error ?? "";
    throw new Error(errorMessage(response.status, serverMessage));
  }

  return response.json() as Promise<T>;
}

function fetchApi<T>(
  endpoint: string,
  body: Record<string, unknown>,
): Promise<T> {
  return request<T>(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function fetchApiGet<T>(endpoint: string): Promise<T> {
  return request<T>(endpoint, { method: "GET" });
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
