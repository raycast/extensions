import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Research subject or domain, not an already formulated research question; 1–2,000 characters. */
  topic: string;
  /** Supplied abstracts, study text or literature notes used as evidence, 1–24,000 characters. This tool does not fetch missing sources. */
  evidence: string;
  /** Optional existing question to focus the analysis; omit when unavailable. */
  question?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("synthesize_literature", input);

/**
 * Synthesize supplied abstracts or literature notes into agreements, contradictions and evidence gaps. Call it to compare sources already collected; it retrieves no new ones.
 */
export default async function tool(input: Input) {
  return runAnalysis("synthesize_literature", { ...input, model: input.model ?? defaultModel() });
}
