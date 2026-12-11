import type { SelectionSnapshot } from "./selection.ts";
import type { Turn } from "./conversation.ts";
import { type ChatConfig, completionURL, missingApiKey } from "./model.ts";
import { type PromptTemplate, templateInstructions } from "./settings.ts";

export type ReplacementOutcome = Readonly<
  | { turnId: string; status: "replaced" }
  | { turnId: string; status: "not-replaced"; reason: string }
>;

// A stopped or failed turn still contains saved input that Retry can resend.
export function requiresEndpointConfirmation(
  turns: readonly Turn[],
  previousEndpoint: string,
  nextEndpoint: string,
): boolean {
  return (
    turns.length > 0 &&
    completionURL(previousEndpoint) !== completionURL(nextEndpoint)
  );
}

/** A regeneration is never permission to repeat an automatic paste. */
export function replacementAfterRegeneration(
  previous: ReplacementOutcome | undefined,
  replacedTurnId: string,
  result: Turn,
  visibleTurnId: string | undefined,
): ReplacementOutcome | undefined {
  if (previous?.turnId !== replacedTurnId || visibleTurnId !== result.id)
    return previous;
  return {
    turnId: result.id,
    status: "not-replaced",
    reason:
      result.status === "complete"
        ? "Regenerated result was not pasted automatically. Use Paste Response or run Replace Selected Text again."
        : "Generation did not complete. No automatic replacement was attempted.",
  };
}

export type ChatStart = {
  title?: string;
  question?: string;
  initialDraft?: string;
  notice?: string;
  context?: string;
  instructions?: string;
  profileId?: string;
  replaceTarget?: SelectionSnapshot;
  previewTarget?: SelectionSnapshot;
};

/** A blocked launch becomes a draft, never a deferred send or paste. */
export function prepareChatStart(
  start: ChatStart,
  profile: ChatConfig,
): ChatStart {
  if (!start.question || !missingApiKey(profile)) return start;
  return {
    ...start,
    question: undefined,
    initialDraft: start.question,
    replaceTarget: undefined,
    notice: start.replaceTarget
      ? "Send to generate a result without replacing the original selection."
      : start.notice,
  };
}

/** Only the original text transformation (or its successful retry) may be applied. */
export function reviewedTurn(
  target: SelectionSnapshot | undefined,
  turns: readonly Turn[],
) {
  const turn = turns[0];
  return target?.app &&
    turns.length === 1 &&
    turn.status === "complete" &&
    turn.question === target.text &&
    turn.answer.trim()
    ? turn
    : undefined;
}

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
