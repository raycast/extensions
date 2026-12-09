import type { SelectionSnapshot } from "./selection.ts";
import { type PromptTemplate, templateInstructions } from "./settings.ts";

export type ReplacementOutcome = Readonly<
  | { turnId: string; status: "replaced" }
  | { turnId: string; status: "not-replaced"; reason: string }
>;

export type ChatStart = {
  title?: string;
  question?: string;
  initialDraft?: string;
  notice?: string;
  context?: string;
  instructions?: string;
  profileId?: string;
  replaceTarget?: SelectionSnapshot;
};

export function chatStart(query?: string): ChatStart {
  return { question: query?.trim() || undefined };
}

export function askSelectedStart(
  query: string | undefined,
  selection: SelectionSnapshot | undefined,
): ChatStart {
  return {
    title: "Ask Selected Text",
    question: selection ? query?.trim() || undefined : undefined,
    initialDraft: selection ? undefined : query?.trim(),
    notice: selection
      ? undefined
      : "No selected text found. Paste the context into your question or launch this command again with text selected.",
    context: selection?.text,
  };
}

export function templateStart(
  template: PromptTemplate,
  language: string,
  selection: SelectionSnapshot | undefined,
): ChatStart {
  return {
    title: template.name,
    question: selection?.text,
    notice: selection
      ? undefined
      : "No selected text found. Type or paste the text you want to process.",
    instructions: templateInstructions(template, language),
    profileId: template.profileId,
  };
}
