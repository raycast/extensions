import { savePaper } from "../lib/storage";
import type { Paper, PaperProvider } from "../lib/types";

type Input = {
  /** The paper id from search-papers. */
  id: string;
  /** Paper title. */
  title: string;
  /** Author names as returned by search-papers. */
  authors: string[];
  /** Publication year, if known. */
  year?: number;
  /** DOI without the https://doi.org/ prefix, if known. */
  doi?: string;
  /** Link to the paper. */
  url: string;
  /** PDF link, if known. */
  pdfUrl?: string;
  /** Database the paper came from. */
  provider?: PaperProvider;
  /** Abstract, if known. */
  abstract?: string;
};

// Writes to the user's saved papers: always ask first, naming the paper.
export const confirmation = async (input: Input) => ({
  message: `Save "${input.title}" to your saved papers?`,
  info: [{ name: "Title", value: input.title }, ...(input.doi ? [{ name: "DOI", value: input.doi }] : [])],
});

/**
 * Save a paper from search results to the user's saved papers in Raycast (on this Mac), to cite later. Only call it when the user asks to save or bookmark a paper. Free, no ChatAcademia request.
 */
export default async function tool(input: Input) {
  const paper: Paper = {
    id: input.id,
    title: input.title,
    authors: input.authors ?? [],
    year: input.year ?? null,
    doi: input.doi ?? null,
    url: input.url,
    pdfUrl: input.pdfUrl ?? null,
    provider: input.provider ?? "openalex",
    abstract: input.abstract ?? null,
    evidenceAvailability: input.abstract ? "abstract" : "metadata",
  };
  const added = await savePaper(paper);
  return { saved: true, alreadySaved: !added, title: paper.title };
}
