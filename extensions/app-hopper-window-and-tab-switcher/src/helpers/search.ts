export interface SearchField {
  value: string;
  weight: number;
}

export interface CompiledSearchQuery {
  readonly rawTerms: readonly string[];
  readonly terms: readonly string[];
  readonly normalizedFull: string;
}

export const SEARCH_WEIGHT = { app: 400, title: 300, url: 100, context: 20 };

const WORD_BOUNDARY = /[\s/._:-]/u;

function hasNonAscii(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    if (value.charCodeAt(index) > 0x7f) return true;
  }
  return false;
}

/** Pure ASCII code points are already in NFKC normal form; skip ICU normalization for them. */
export function normalizeSearchText(value: string): string {
  if (!value) return "";
  return hasNonAscii(value) ? value.normalize("NFKC").toLowerCase() : value.toLowerCase();
}

export function searchTerms(query: string): string[] {
  return query.trim().split(/\s+/u).filter(Boolean);
}

export function compileSearchQuery(query: string): CompiledSearchQuery {
  const trimmed = query.trim();
  if (!trimmed) return { rawTerms: [], terms: [], normalizedFull: "" };
  const rawTerms = trimmed.split(/\s+/u).filter(Boolean);
  return {
    rawTerms,
    terms: rawTerms.map(normalizeSearchText),
    normalizedFull: normalizeSearchText(trimmed),
  };
}

/** Score already-normalized field values against a pre-compiled query. */
export function scoreNormalizedFields(compiled: CompiledSearchQuery, values: readonly SearchField[]): number | null {
  const { terms, normalizedFull } = compiled;
  if (terms.length === 0) return 0;
  let score = 0;
  for (let termIndex = 0; termIndex < terms.length; termIndex++) {
    const term = terms[termIndex];
    let best = -1;
    for (let fieldIndex = 0; fieldIndex < values.length; fieldIndex++) {
      const { value, weight } = values[fieldIndex];
      const index = value.indexOf(term);
      if (index < 0) continue;
      const quality = value === term ? 40 : index === 0 ? 30 : WORD_BOUNDARY.test(value[index - 1]) ? 20 : 10;
      const candidate = weight + quality;
      if (candidate > best) best = candidate;
    }
    if (best < 0) return null;
    score += best;
  }
  for (let fieldIndex = 0; fieldIndex < values.length; fieldIndex++) {
    if (values[fieldIndex].value === normalizedFull) {
      score += 60;
      break;
    }
  }
  return score;
}

/** Every term must match, but terms may match different fields of the same target. */
export function searchScore(query: string, fields: SearchField[]): number | null {
  const compiled = compileSearchQuery(query);
  if (compiled.terms.length === 0) return 0;
  return scoreNormalizedFields(
    compiled,
    fields.map(({ value, weight }) => ({ value: normalizeSearchText(value), weight })),
  );
}

export function matchesSearch(value: string, query: string): boolean {
  const terms = searchTerms(query);
  if (terms.length === 0) return true;
  const normalizedValue = normalizeSearchText(value);
  return terms.every((term) => normalizedValue.includes(normalizeSearchText(term)));
}

/** Content results need an actual content match, not just an inherited app name. */
export function matchesAnySearchTerm(query: string, values: string[]): boolean {
  const terms = searchTerms(query).map(normalizeSearchText);
  if (terms.length === 0 || values.length === 0) return false;
  const normalizedValues = values.map(normalizeSearchText);
  return terms.some((term) => normalizedValues.some((value) => value.includes(term)));
}

/** Consume only terms explained by the selected app/window; preserve original remaining text. */
export function remainingSearch(query: string, contexts: string[]): string {
  if (!query) return "";
  const rawTerms = searchTerms(query);
  if (rawTerms.length === 0) return "";
  if (contexts.length === 0) return rawTerms.join(" ");
  const normalizedContexts = contexts.map(normalizeSearchText);
  return rawTerms
    .filter((term) => {
      const normalizedTerm = normalizeSearchText(term);
      return !normalizedContexts.some((context) => context.includes(normalizedTerm));
    })
    .join(" ");
}

export function rankSearch<T>(items: T[], query: string, fields: (item: T) => SearchField[]): T[] {
  const compiled = compileSearchQuery(query);
  if (compiled.terms.length === 0) return items;
  return items
    .map((item, order) => ({
      item,
      order,
      score: scoreNormalizedFields(
        compiled,
        fields(item).map(({ value, weight }) => ({ value: normalizeSearchText(value), weight })),
      ),
    }))
    .filter((entry): entry is { item: T; order: number; score: number } => entry.score !== null)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map(({ item }) => item);
}
