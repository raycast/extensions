import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Research subject or domain, not an already formulated research question; 1–2,000 characters. */
  topic: string;
  /** Supplied abstracts, study text or literature notes used as evidence, 1–24,000 characters. This tool does not fetch missing sources. */
  evidence: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("identify_research_gaps", input);

/**
 * Identify candidate research gaps within the literature evidence supplied in the request, with the evidence basis and the validation each gap needs. Call it after sources have been collected; it runs no search and makes no novelty claim.
 */
export default async function tool(input: Input) {
  return runAnalysis("identify_research_gaps", { ...input, model: input.model ?? defaultModel() });
}
