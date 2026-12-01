import { getPaperEvidence } from "../lib/api";
import { creditConfirmation } from "../lib/tool-helpers";

type Input = {
  /** The opaque paper id exactly as returned by search-papers or verify-citations. Do not decode it, add a prefix or pass a title. */
  id: string;
};

export const confirmation = async (input: Input) =>
  creditConfirmation("Fetch paper details", "3 ChatAcademia credits", [{ name: "Paper id", value: input.id }]);

/**
 * Fetch the metadata and the available abstract of one paper by the id that search-papers returned. Use it to re-check a source or when the abstract was missing. It never returns paywalled full text.
 */
export default async function tool(input: Input) {
  return getPaperEvidence(input.id);
}
