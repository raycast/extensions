import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** One explicit research claim to assess against the supplied evidence, 1–2,000 characters. */
  claim: string;
  /** Supplied abstracts, study text or literature notes used as evidence, 1–24,000 characters. This tool does not fetch missing sources. */
  evidence: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("evaluate_research_claim", input);

/**
 * Assess one claim against supplied evidence and return supports, refutes, mixed or insufficient with reasoning and caveats. Call it to check a specific claim; the sources are not independently verified.
 */
export default async function tool(input: Input) {
  return runAnalysis("evaluate_research_claim", { ...input, model: input.model ?? defaultModel() });
}
