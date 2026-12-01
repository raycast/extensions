import { verifyCitations } from "../lib/api";
import { extractTitle } from "../lib/references";
import { creditConfirmation } from "../lib/tool-helpers";

type Input = {
  /** One to five reference titles exactly as the user wrote them (title only, 1–150 characters each). If the user pastes full references, pass the title part of each. More than five: call the tool again for the rest. */
  titles: string[];
};

export const confirmation = async (input: Input) =>
  creditConfirmation(
    `Verify ${input.titles.length} reference${input.titles.length === 1 ? "" : "s"}`,
    `${3 * input.titles.length} ChatAcademia credits`,
    input.titles.slice(0, 5).map((title, index) => ({ name: `Reference ${index + 1}`, value: title })),
  );

/**
 * Check that references exist: looks up each title in Crossref, then OpenAlex, Semantic Scholar and arXiv. Returns "matched", "possible-match" or "not-found" per title with the matching database and candidate papers. A match does not prove the source supports a claim; "not-found" does not prove fabrication (books, reports and very new work can be missing).
 */
export default async function tool(input: Input) {
  const titles = input.titles.map(extractTitle).filter(Boolean).slice(0, 5);
  return verifyCitations(titles);
}
