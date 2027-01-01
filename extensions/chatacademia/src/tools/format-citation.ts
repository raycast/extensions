import { CITATION_STYLES, formatCitation, formatInTextCitation, type CitationStyle } from "../lib/citation";

type Input = {
  /** Paper title. */
  title: string;
  /** Author names, in order, as returned by search-papers (e.g. "Jane Q. Doe" or "Doe JQ"). */
  authors: string[];
  /** Publication year, if known. */
  year?: number;
  /** DOI without the https://doi.org/ prefix, if known. */
  doi?: string;
  /** Link to the paper; used when there is no DOI. */
  url?: string;
  /** Citation style: "apa", "mla", "chicago", "harvard", "ieee", "vancouver", "bibtex" or "ris". Omit for APA. */
  style?: CitationStyle;
};

/**
 * Format a reference for a paper from search-papers in a citation style (APA 7, MLA, Chicago, Harvard, IEEE, Vancouver, BibTeX or RIS) plus an in-text citation. Free and local. Journal, volume and pages are not available, so tell the user to complete them if their style requires it.
 */
export default async function tool(input: Input) {
  const style = input.style && (CITATION_STYLES as readonly string[]).includes(input.style) ? input.style : "apa";
  const paper = {
    title: input.title,
    authors: input.authors ?? [],
    year: input.year ?? null,
    doi: input.doi ?? null,
    url: input.url ?? "",
  };
  return { style, citation: formatCitation(paper, style), inText: formatInTextCitation(paper) };
}
