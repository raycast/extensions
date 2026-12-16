export interface Preferences {
  apiKey: string;
  convexUrl?: string;
}

export interface SearchResult {
  id: string | null;
  tmdbId?: number;
  title: string;
  year: number;
  type: "movie" | "series";
  posterUrl: string | null;
  source: "cache" | "tmdb";
}

export interface SearchResponse {
  results: SearchResult[];
  correctedFrom?: string;
  correctedTo?: string;
}

export interface CheckResult {
  movieId?: string | null;
  title: string;
  verdict: "watch" | "skip" | "maybe";
  matchScore: number;
  explanation: string;
  type: "movie" | "series";
  year: number;
  similarTo: string[];
  posterUrl: string | null;
}

export interface MoodRecommendation {
  title: string;
  year: number;
  type: "movie" | "series";
  reason: string;
  matchScore: number;
  similarTo: string[];
  availableOn: string[];
  posterUrl: string | null;
}

export interface MoodResponse {
  recommendations: MoodRecommendation[];
}

export interface MovieDetails {
  title: string;
  year: number;
  type: "movie" | "series";
  overview: string | null;
  runtime: number | null;
  runtimeUnit?: "minutes" | "minutes_per_episode";
  genres: number[];
  trailerUrl: string | null;
  posterUrl: string | null;
  watchProviders: {
    flatrate?: { id: number; name: string; logoPath?: string }[];
    rent?: { id: number; name: string; logoPath?: string }[];
    buy?: { id: number; name: string; logoPath?: string }[];
  } | null;
  availability?: {
    country: "US";
    source: "JustWatch";
    fetchedAt: number;
    link: string;
    flatrate: { id: number; name: string; logoPath?: string }[];
    rent: { id: number; name: string; logoPath?: string }[];
    buy: { id: number; name: string; logoPath?: string }[];
  } | null;
}

export interface WatchlistResponse {
  success: boolean;
  message: string;
}

export interface RatingResponse {
  success: boolean;
  message: string;
}

export interface WatchlistItem {
  _id: string;
  movieId?: string;
  title: string;
  year?: number;
  type?: string;
  posterUrl?: string;
  reason?: string;
  matchScore?: number;
  addedAt: number;
}

export interface WatchlistListResponse {
  items: WatchlistItem[];
}

export interface MarkWatchedResponse {
  success: boolean;
  message: string;
}
