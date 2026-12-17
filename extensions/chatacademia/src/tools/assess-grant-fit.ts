import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** The research proposal to compare with grant requirements, 1–24,000 characters. */
  proposal: string;
  /** Actual supplied grant eligibility and assessment requirements, 1–24,000 characters; do not invent missing requirements. */
  grantRequirements: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("assess_grant_fit", input);

/**
 * Compare a proposal with supplied grant requirements and return aligned and missing requirements with suggested improvements. Call it when the user has both a proposal and a specific call; it does not check current deadlines.
 */
export default async function tool(input: Input) {
  return runAnalysis("assess_grant_fit", { ...input, model: input.model ?? defaultModel() });
}
