import { prompts } from "../data/prompts.schema";
import { pickFresh } from "../lib/pick";
import { getRecent } from "../lib/storage";
import type { PromptKind } from "../types";

type Input = {
  /** "person" for a prompt about someone, "experience" for a prompt about something that happened. Leave empty for either. */
  kind?: PromptKind;
};

/** Returns one gratitude reflection prompt from Kind Words, avoiding prompts the user answered recently. */
export default async function tool(input: Input = {}) {
  const pool =
    input.kind === "person" || input.kind === "experience" ? prompts.filter((p) => p.kind === input.kind) : prompts;
  const prompt = pickFresh(pool, await getRecent("prompts"));
  if (!prompt) throw new Error("No questions available.");
  return {
    id: prompt.id,
    kind: prompt.kind,
    question: prompt.text,
    hint: prompt.context,
    exampleAnswers: prompt.examples,
  };
}
