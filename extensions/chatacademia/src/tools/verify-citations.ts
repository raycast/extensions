import { verifyCitations } from "../lib/api";
import { cleanTitles } from "../lib/references";
import { creditConfirmation } from "../lib/tool-helpers";

type Input = {
  /** One to five reference titles exactly as the user wrote them (title only, 1–150 characters each). If the user pastes full references, pass the title part of each. More than five: call the tool again for the rest. */
  titles: string[];
};

export const confirmation = async (input: Input) => {
  const titles = cleanTitles(input.titles);
  return creditConfirmation(
    `Verify ${titles.length} reference${titles.length === 1 ? "" : "s"}`,
    `${3 * titles.length} ChatAcademia credits`,
    titles.map((title, index) => ({ name: `Reference ${index + 1}`, value: title })),
  );
};

/**
 * Check that references exist: looks up each title in Crossref, then OpenAlex, Semantic Scholar and arXiv. Returns "matched", "possible-match" or "not-found" per title with the matching database and candidate papers. A match does not prove the source supports a claim; "not-found" does not prove fabrication (books, reports and very new work can be missing).
 */
export default async function tool(input: Input) {
  return verifyCitations(cleanTitles(input.titles));
}
