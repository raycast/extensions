import type { Prompt, PromptKind } from "../types";
import type { NewSaved } from "./saved";

export const PROMPT_KIND_LABEL: Record<PromptKind, string> = { person: "Person", experience: "Experience" };

export function savedQuestion(prompt: Prompt): NewSaved {
  return { kind: "question", text: prompt.text, sourceId: prompt.id };
}
