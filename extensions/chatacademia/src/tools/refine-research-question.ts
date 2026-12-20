import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Research subject or domain, not an already formulated research question; 1–2,000 characters. */
  topic: string;
  /** The existing research question to refine, analyze or plan around; 1–2,000 characters. */
  question: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("refine_research_question", input);

/**
 * Refine an existing research question for clarity, scope, measurable constructs and feasibility, and return alternatives and operational definitions. Call it when the user already has a question to improve.
 */
export default async function tool(input: Input) {
  return runAnalysis("refine_research_question", { ...input, model: input.model ?? defaultModel() });
}
