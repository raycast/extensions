import { getPreferenceValues } from "@raycast/api";
import {
  normalizeSearchQuery,
  readJournalCache,
  readSearchCache,
  writeJournalCache,
  writeSearchCache,
} from "./cache.ts";
import { parseIssnInput } from "./issn.ts";
import {
  fetchJournalByIssn,
  fetchJournalSearch,
  OpenAlexError,
  sanitizeApiKey,
  type JournalSearchResult,
  type JournalSource,
} from "./openalex.ts";
import type { ApiKeyProblem } from "./presentation.ts";

export type ApiKeyResolution = { ok: true; apiKey: string } | { ok: false; problem: ApiKeyProblem };

export function resolveApiKey(raw: string | null | undefined): ApiKeyResolution {
  if (typeof raw !== "string" || raw.trim().length === 0) return { ok: false, problem: "missing" };
  const apiKey = sanitizeApiKey(raw);
  return apiKey ? { ok: true, apiKey } : { ok: false, problem: "malformed" };
}

export function getApiKeyResolution(): ApiKeyResolution {
  const { apiKey } = getPreferenceValues<Preferences>();
  return resolveApiKey(apiKey);
}

interface JournalRequestOptions {
  apiKey: string;
  signal?: AbortSignal;
  refresh?: boolean;
}

export async function getJournalByIssn(issn: string, options: JournalRequestOptions): Promise<JournalSource> {
  const parsed = parseIssnInput(issn);
  if (parsed.kind !== "valid") {
    throw new OpenAlexError("not_found", "OpenAlex has no record for this ISSN.");
  }

  if (!options.refresh) {
    const cached = await readJournalCache(parsed.issn);
    if (cached) return cached;
  }

  const journal = await fetchJournalByIssn(parsed.issn, options);
  await writeJournalCache(journal);
  return journal;
}

export async function searchJournals(query: string, options: JournalRequestOptions): Promise<JournalSearchResult> {
  const normalized = normalizeSearchQuery(query);

  if (!options.refresh) {
    const cached = await readSearchCache(normalized);
    if (cached) return cached;
  }

  const result = await fetchJournalSearch(normalized, options);
  await writeSearchCache(normalized, result);
  return result;
}
