import { TRANSLATE_BASE_INSTRUCTION } from "../storage/commands";
import type { ChatMessage, PromptCommand, ManagedCommand } from "../types";

/** Both panel and in-place Translate commands share the translation config shape. */
export function isTranslateCommand(command: ManagedCommand): boolean {
  return command.kind !== "conversation" && (command.id === "translate" || command.id === "translate-in-place");
}

/** Build one coherent system instruction: base + language rule + user extra. */
export function buildTranslateSystem(command: PromptCommand, language?: string): string {
  const parts: string[] = [TRANSLATE_BASE_INSTRUCTION];

  const target = language?.trim();
  if (target) {
    // Explicit target language overrides the configured first/second-language rule.
    parts.push(`Translate the text into ${target}.`);
  } else {
    const first = command.defaults?.firstLang?.trim();
    const second = command.defaults?.secondLang?.trim();
    if (first && second) {
      parts.push(
        `Translate text in ${first} into ${second}, and text in ${second} into ${first}. For any other language, translate into ${first}.`,
      );
    } else if (first) {
      parts.push(`Translate all text into ${first}.`);
    }
  }

  const extra = command.prompt?.trim();
  if (extra) {
    parts.push(extra);
  }

  return parts.join(" ");
}

/** Effective system prompt for display (configured languages; no one-off argument override). */
export function getEffectivePrompt(command: PromptCommand): string {
  return buildCommandSystem(command);
}

/** Build the system instruction for any prompt command (Translate uses its built-in base + language rule). */
export function buildCommandSystem(command: PromptCommand, language?: string): string {
  return isTranslateCommand(command) ? buildTranslateSystem(command, language) : command.prompt.trim();
}

/** Build messages for a prompt command: system instruction + selected text as user message. */
export function buildPromptMessages(command: PromptCommand, selectedText: string, language?: string): ChatMessage[] {
  return [
    { role: "system", content: buildCommandSystem(command, language) },
    { role: "user", content: selectedText },
  ];
}
