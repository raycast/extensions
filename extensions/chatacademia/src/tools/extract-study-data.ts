import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Caller-supplied study text, abstracts or evidence notes, 1–24,000 characters. Do not invent missing source content. */
  text: string;
  /** One to twenty study field names to extract. An unavailable field returns null, never a guessed value. */
  fields: string[];
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("extract_study_data", input);

/**
 * Extract one to twenty named fields from supplied study text, each with its exact supporting passage, or null when the text does not contain it. Call it for structured data extraction from a paper.
 */
export default async function tool(input: Input) {
  return runAnalysis("extract_study_data", { ...input, model: input.model ?? defaultModel() });
}
