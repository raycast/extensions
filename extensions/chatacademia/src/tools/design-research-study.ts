import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Research subject or domain, not an already formulated research question; 1–2,000 characters. */
  topic: string;
  /** The existing research question to refine, analyze or plan around; 1–2,000 characters. */
  question: string;
  /** Target study population or setting, 1–2,000 characters. */
  population: string;
  /** Available time, data, budget and methodological constraints, 1–2,000 characters. */
  resources: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("design_research_study", input);

/**
 * Propose a study design, measurements, analysis plan, confounders and ethics considerations for a question, population and available resources. Call it for early study planning.
 */
export default async function tool(input: Input) {
  return runAnalysis("design_research_study", { ...input, model: input.model ?? defaultModel() });
}
