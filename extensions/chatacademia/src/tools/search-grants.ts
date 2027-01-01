import { defaultResultLimit, searchGrants } from "../lib/api";
import { addRecentSearch } from "../lib/storage";
import { creditConfirmation } from "../lib/tool-helpers";
import type { GrantProvider } from "../lib/types";

type Input = {
  /** Concise research keywords, 1–150 characters (for example "early-career climate adaptation"). */
  query: string;
  /** Funding sources, one to four of: "grants-gov" (open US opportunities), "nih-reporter", "cordis", "ukri" (mostly already funded projects). Omit for grants-gov. */
  providers?: GrantProvider[];
  /** Number of results, 1–20. */
  limit?: number;
  /** Zero-based offset for the next page, 0–100. */
  offset?: number;
  /** Earliest closing date, YYYY-MM-DD. */
  deadlineFrom?: string;
  /** Latest closing date, YYYY-MM-DD. */
  deadlineTo?: string;
};

export const confirmation = async (input: Input) =>
  creditConfirmation("Search funding", "3 ChatAcademia credits", [
    { name: "Query", value: input.query },
    { name: "Sources", value: (input.providers ?? ["grants-gov"]).join(", ") },
  ]);

/**
 * Search grant opportunities (Grants.gov) and funded research projects (NIH RePORTER, CORDIS, UKRI). Each result has a kind: "opportunity" (a call that can be applied to) or "funded-project" (already awarded, useful to see what gets funded). Closing dates may be missing or outdated: tell the user to confirm on the funder's page.
 */
export default async function tool(input: Input) {
  const result = await searchGrants({ ...input, limit: input.limit ?? defaultResultLimit() });
  await addRecentSearch("grants", input.query);
  return result;
}
