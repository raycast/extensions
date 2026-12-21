import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Caller-supplied study text, abstracts or evidence notes, 1–24,000 characters. Do not invent missing source content. */
  text: string;
  /** Optional existing question to focus the analysis; omit when unavailable. */
  question?: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("summarize_academic_text", input);

/**
 * Summarize supplied paper text or abstracts into a summary, findings, methods and open questions. Call it to condense academic material the user provides.
 */
export default async function tool(input: Input) {
  return runAnalysis("summarize_academic_text", { ...input, model: input.model ?? defaultModel() });
}
