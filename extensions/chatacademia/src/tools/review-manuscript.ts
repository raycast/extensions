import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Caller-supplied study text, abstracts or evidence notes, 1–24,000 characters. Do not invent missing source content. */
  text: string;
  /** Academic field and relevant review conventions, 1–2,000 characters. */
  discipline: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("review_manuscript", input);

/**
 * Give draft peer-review feedback on supplied manuscript text: summary, strengths, and major and minor issues with recommendations. Call it for a critique of a draft; it is not a journal decision.
 */
export default async function tool(input: Input) {
  return runAnalysis("review_manuscript", { ...input, model: input.model ?? defaultModel() });
}
