import type { CatalogResult, ModelRef, ManagedCommand } from "../types";
import { ChatRequestError, streamChatCompletion, isAbortError, type CompletionResult } from "./chat-completions";
import { buildPromptMessages } from "./command-prompt";
import { addTokens, markUsage } from "../storage/model-usage";

export interface GenerateCommandOptions {
  command: ManagedCommand;
  catalog: CatalogResult;
  selectedText: string;
  /** Explicit target language from the command argument; overrides configured language rules (Translate only). */
  language?: string;
  signal?: AbortSignal;
  /** Receives the full accumulated text of the current attempt (not a delta). */
  onText?: (text: string) => void;
  /** Called when a model attempt fails and the next one is about to start. */
  onReset?: () => void;
}

/** Resolve candidate models in order: Specific = [chosen], Auto = all (providers.yaml order). */
export function resolveModelCandidates(command: ManagedCommand, catalog: CatalogResult): ModelRef[] {
  const models = catalog.status === "ready" ? catalog.models : [];
  if (command.modelMode === "specific" && command.modelKey) {
    const chosen = models.find((m) => m.key === command.modelKey);
    return chosen ? [chosen] : [];
  }
  return models;
}

/**
 * Shared generation core: resolve model candidates, build messages, stream the result.
 * Auto mode tries candidates in order until one succeeds (fallback); a cancelled request never falls back.
 */
export async function generateCommandText(options: GenerateCommandOptions): Promise<CompletionResult> {
  const { command, catalog, selectedText, language, signal, onText, onReset } = options;
  if (command.kind === "conversation") {
    throw new Error("Conversation commands do not support selected-text generation");
  }
  const candidates = resolveModelCandidates(command, catalog);
  if (candidates.length === 0) {
    throw new Error("No model available");
  }

  const messages = buildPromptMessages(command, selectedText, language);
  if (!messages[0]?.content.trim()) {
    throw new Error("No prompt configured for this command. Set one in Manage Commands.");
  }
  let lastError: unknown = new Error("No model available");
  for (const model of candidates) {
    let received = "";
    let usedTokens: number | undefined;
    try {
      const result = await streamChatCompletion({
        modelRef: model,
        messages,
        signal,
        onDelta: (delta) => {
          received += delta;
          onText?.(received);
        },
        onUsage: (tokens) => {
          usedTokens = tokens;
        },
      });
      if (!result.text.trim()) {
        throw result.incompleteReason
          ? new ChatRequestError(result.incompleteReason)
          : new Error("The model returned no text");
      }
      if (result.incompleteReason) {
        // In Auto mode, let the next candidate try to produce a complete answer.
        // With only one candidate, return the partial text so the UI can show it
        // while keeping replacement and auto-copy disabled.
        if (candidates.length > 1) {
          throw new ChatRequestError(result.incompleteReason);
        }
        return result;
      }
      void markUsage(model.key);
      if (usedTokens !== undefined) void addTokens(model.key, usedTokens);
      return result;
    } catch (error) {
      if (isAbortError(error)) throw error;
      lastError = error;
      // A failed attempt may have streamed partial text — clear it before trying the next model.
      onReset?.();
    }
  }
  throw lastError;
}

/** Resolve a command config from a loaded store by id. */
export function findCommand(commands: ManagedCommand[] | undefined, id: string): ManagedCommand | undefined {
  return commands?.find((c) => c.id === id);
}
