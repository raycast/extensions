import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Caller-supplied study text, abstracts or evidence notes, 1–24,000 characters. Do not invent missing source content. */
  text: string;
  /** Intended audience and their background knowledge, 1–2,000 characters. */
  audience: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("create_poster_outline", input);

/**
 * Create a research poster content outline with sections and visual suggestions from supplied study material. Call it to plan a poster; no image is generated.
 */
export default async function tool(input: Input) {
  return runAnalysis("create_poster_outline", { ...input, model: input.model ?? defaultModel() });
}
