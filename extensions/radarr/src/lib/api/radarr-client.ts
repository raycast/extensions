import { getActiveRadarrInstance, getRadarrInstances, type RadarrInstance } from "@/lib/types/config";
import type { Movie } from "@/lib/types/movie";
import { formatFileSize } from "@/lib/utils/formatting";

/**
 * Toast-free Radarr V3 client used by AI tools.
 * Unlike the command hooks, every failure is thrown so the AI receives the error instead of an empty result.
 */

const REQUEST_TIMEOUT_MS = 15_000;

type QueryParams = Record<string, string | number | boolean | undefined>;

interface RequestOptions {
  method?: "GET" | "POST";
  params?: QueryParams;
  body?: unknown;
}

export async function radarrRequest<T>(
  instance: RadarrInstance,
  endpoint: string,
  { method = "GET", params, body }: RequestOptions = {},
): Promise<T> {
  const url = new URL(`${instance.url}/api/v3${endpoint}`);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { "X-Api-Key": instance.apiKey, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(`Could not reach Radarr instance "${instance.name}": ${describeNetworkError(error)}`);
  }

  if (!response.ok) {
    const details = (await response.text().catch(() => "")).slice(0, 500);
    throw new Error(
      `Radarr instance "${instance.name}" returned HTTP ${response.status} ${response.statusText}${details ? `: ${details}` : ""}`,
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    const contentType = response.headers.get("content-type") ?? "unknown";
    throw new Error(
      `Radarr instance "${instance.name}" returned a non-JSON response (${contentType}). Check the instance URL, including any URL base.`,
    );
  }
}

function describeNetworkError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  if (error.name === "TimeoutError") return `no response after ${REQUEST_TIMEOUT_MS / 1000} seconds`;
  const code = (error.cause as { code?: string } | undefined)?.code;
  return code ? `${error.message} (${code})` : error.message;
}

/** Resolves an instance by name (case-insensitive), falling back to the active instance from preferences. */
export function resolveInstance(name?: string): RadarrInstance {
  const requested = name?.trim();
  if (!requested) return getActiveRadarrInstance();

  const instances = getRadarrInstances();
  const match = instances.find(instance => instance.name.toLowerCase() === requested.toLowerCase());
  if (!match) {
    const available = instances.map(instance => `"${instance.name}"`).join(", ");
    throw new Error(`Unknown Radarr instance "${requested}". Configured instances: ${available}`);
  }

  return match;
}

export function clampLimit(limit: number | undefined, fallback: number, max: number): number {
  if (limit === undefined || !Number.isFinite(limit)) return fallback;
  return Math.min(Math.max(Math.floor(limit), 1), max);
}

export function truncate(text: string | undefined, maxLength: number): string | undefined {
  if (!text) return undefined;
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

/** Lowercases, strips diacritics and punctuation, and splits text into words. */
export function toSearchWords(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** Compact, AI-friendly projection of a Radarr movie. */
export function toMovieSummary(movie: Movie) {
  return {
    id: movie.id,
    title: movie.title,
    year: movie.year,
    tmdbId: movie.tmdbId,
    imdbId: movie.imdbId,
    status: movie.status,
    monitored: movie.monitored,
    downloaded: movie.hasFile,
    quality: movie.movieFile?.quality.quality.name,
    fileSize: movie.movieFile ? formatFileSize(movie.movieFile.size) : undefined,
    genres: movie.genres,
    runtimeMinutes: movie.runtime || undefined,
    inCinemas: movie.inCinemas,
    digitalRelease: movie.digitalRelease,
    physicalRelease: movie.physicalRelease,
    imdbRating: movie.ratings?.imdb?.value,
  };
}
