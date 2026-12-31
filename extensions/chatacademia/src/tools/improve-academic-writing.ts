import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Caller-supplied study text, abstracts or evidence notes, 1–24,000 characters. Do not invent missing source content. */
  text: string;
  /** Requested editing goal, tone or audience; preserve the supplied factual claims. */
  goal: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("improve_academic_writing", input);

/**
 * Revise supplied text for clarity and academic style while preserving facts, citations and uncertainty, and list the changes made. Call it to edit prose rather than critique a manuscript.
 */
export default async function tool(input: Input) {
  return runAnalysis("improve_academic_writing", { ...input, model: input.model ?? defaultModel() });
}
