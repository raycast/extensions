import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Research subject or domain, not an already formulated research question; 1–2,000 characters. */
  topic: string;
  /** The existing research question to refine, analyze or plan around; 1–2,000 characters. */
  question: string;
  /** The review methodology explicitly chosen for the proposed protocol. */
  reviewType: "systematic" | "scoping" | "narrative";
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("create_review_protocol", input);

/**
 * Draft a systematic, scoping or narrative review protocol with screening criteria, extraction fields and bias assessment. Call it before a literature review; it does not conduct or register the review.
 */
export default async function tool(input: Input) {
  return runAnalysis("create_review_protocol", { ...input, model: input.model ?? defaultModel() });
}
