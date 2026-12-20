import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Research subject or domain, not an already formulated research question; 1–2,000 characters. */
  topic: string;
  /** The existing research question to refine, analyze or plan around; 1–2,000 characters. */
  question: string;
  /** One to eight target academic database names for proposed search strategies; no searches are executed. */
  databases: string[];
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("create_search_strategy", input);

/**
 * Draft database-specific Boolean search strategies, synonyms and screening criteria for a research question. Call it to plan a literature search; the queries are proposals and are not run.
 */
export default async function tool(input: Input) {
  return runAnalysis("create_search_strategy", { ...input, model: input.model ?? defaultModel() });
}
