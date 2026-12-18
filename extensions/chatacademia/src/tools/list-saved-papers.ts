import { getSavedPapers } from "../lib/storage";

/**
 * List the papers the user saved in the ChatAcademia Raycast extension (stored on this Mac), newest first, with title, authors, year, DOI and link. Free, no ChatAcademia request.
 */
export default async function tool() {
  const papers = await getSavedPapers();
  return papers.map(({ id, title, authors, year, doi, url, pdfUrl, provider, savedAt }) => ({
    id,
    title,
    authors,
    year,
    doi,
    url,
    pdfUrl,
    provider,
    savedAt,
  }));
}
