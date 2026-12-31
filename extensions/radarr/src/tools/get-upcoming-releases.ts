import { clampLimit, radarrRequest, resolveInstance, toMovieSummary } from "@/lib/api/radarr-client";
import type { CalendarMovie } from "@/lib/types/movie";

type Input = {
  /** Start of the period as an ISO 8601 date (YYYY-MM-DD), inclusive. Defaults to today. */
  startDate?: string;
  /** End of the period as an ISO 8601 date (YYYY-MM-DD). Defaults to 60 days after the start date. */
  endDate?: string;
  /** Maximum number of movies to return, between 1 and 100. Defaults to 50. */
  limit?: number;
  /** Name of the Radarr instance to use. Omit to use the active instance from the extension preferences. */
  instance?: string;
};

const DAY_IN_MS = 24 * 60 * 60 * 1000;

/** Parses a YYYY-MM-DD date as UTC midnight so a whole day is covered. */
function parseDate(value: string | undefined, label: string): Date | undefined {
  if (!value?.trim()) return undefined;
  const date = new Date(`${value.trim().slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid ${label} "${value}". Use the YYYY-MM-DD format.`);
  return date;
}

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function today(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

/**
 * Lists movies from the Radarr calendar (cinema, digital and physical releases) for a period, including unmonitored movies.
 */
export default async function tool(input: Input) {
  const instance = resolveInstance(input.instance);
  const start = parseDate(input.startDate, "startDate") ?? today();
  const end = parseDate(input.endDate, "endDate") ?? new Date(start.getTime() + 60 * DAY_IN_MS);
  if (end < start) throw new Error("endDate must be after startDate.");
  const limit = clampLimit(input.limit, 50, 100);

  const movies = await radarrRequest<CalendarMovie[]>(instance, "/calendar", {
    params: { start: toDateString(start), end: toDateString(end), unmonitored: true },
  });

  return {
    instance: instance.name,
    startDate: toDateString(start),
    endDate: toDateString(end),
    total: movies.length,
    returned: Math.min(limit, movies.length),
    movies: movies.slice(0, limit).map(toMovieSummary),
  };
}
