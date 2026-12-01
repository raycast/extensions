import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Research subject or domain, not an already formulated research question; 1–2,000 characters. */
  topic: string;
  /** Supplied abstracts, study text or literature notes used as evidence, 1–24,000 characters. This tool does not fetch missing sources. */
  evidence: string;
  /** Intended audience and their background knowledge, 1–2,000 characters. */
  audience: string;
  /** Total presentation duration in minutes, including planned discussion; 5–180. */
  durationMinutes: number;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("prepare_academic_seminar", input);

/**
 * Prepare a timed seminar outline with discussion and anticipated questions from supplied evidence, for a given audience and duration. Call it to plan a presentation.
 */
export default async function tool(input: Input) {
  return runAnalysis("prepare_academic_seminar", { ...input, model: input.model ?? defaultModel() });
}
