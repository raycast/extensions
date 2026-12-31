import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Research subject or domain, not an already formulated research question; 1–2,000 characters. */
  topic: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
  /** Number of requested questions, 1–15; default 10. */
  count?: number;
};

export const confirmation = async (input: Input) => analysisConfirmation("brainstorm_research_questions", input);

/**
 * Generate candidate research questions for a topic, each with rationale and feasibility. Call it when the user has a topic but no question yet. It does not establish novelty.
 */
export default async function tool(input: Input) {
  return runAnalysis("brainstorm_research_questions", { ...input, model: input.model ?? defaultModel() });
}
