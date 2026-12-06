import { defaultPaperProviders, defaultResultLimit, searchPapers } from "../lib/api";
import { addRecentSearch } from "../lib/storage";
import { creditConfirmation } from "../lib/tool-helpers";
import type { PaperProvider } from "../lib/types";

type Input = {
  /** Concise academic keywords or a Boolean query, 1–150 characters (for example "formative assessment higher education"). Not a conversational sentence. */
  query: string;
  /** Databases to search, one to eight of: "pubmed", "openalex", "crossref", "arxiv", "semantic-scholar", "europe-pmc", "eric", "google-scholar". Pick the ones that fit the field (PubMed/Europe PMC for biomedicine, arXiv for physics and computing, ERIC for education). Omit to use the user's default databases. */
  providers?: PaperProvider[];
  /** Number of papers to return, 1–20. Use the number the user asks for; omit for the user's default (usually 10). */
  limit?: number;
  /** Zero-based offset for the next page of results, 0–100. */
  offset?: number;
  /** Inclusive earliest publication year, e.g. 2020. */
  yearFrom?: number;
  /** Inclusive latest publication year. */
  yearTo?: number;
};

export const confirmation = async (input: Input) =>
  creditConfirmation("Search papers", "3 ChatAcademia credits", [
    { name: "Query", value: input.query },
    { name: "Databases", value: (input.providers ?? defaultPaperProviders()).join(", ") },
  ]);

/**
 * Search academic papers in scholarly databases through ChatAcademia. Returns title, authors, year, DOI, link, PDF link when available, abstract when available and an opaque id per paper (abstracts and metadata, never full text). Cite papers with their DOI or link; do not invent papers that are not in the results.
 */
export default async function tool(input: Input) {
  const result = await searchPapers({ ...input, limit: input.limit ?? defaultResultLimit() });
  await addRecentSearch("papers", input.query);
  return result;
}
