// Multi-turn message assembly. Only final answers are re-sent to the model;
// reasoning_content is deliberately excluded from history.

import { ChatMessage, Turn } from "../types";

export interface BuildOptions {
  systemPrompt?: string;
  /** Number of most recent completed Q/A turns to include. 0 = unlimited. */
  maxTurns: number;
}

/**
 * Build the messages array for the next request.
 * Order: [system?, ...windowed history (user,assistant)*, current user].
 */
export function buildMessages(
  turns: Turn[],
  query: string,
  opts: BuildOptions,
): ChatMessage[] {
  const messages: ChatMessage[] = [];
  const system = opts.systemPrompt?.trim();
  if (system) messages.push({ role: "system", content: system });

  const completed = turns.filter((t) => t.query.trim() && t.answer.trim());
  const window =
    opts.maxTurns > 0 ? completed.slice(-opts.maxTurns) : completed;

  for (const turn of window) {
    messages.push({ role: "user", content: turn.query });
    messages.push({ role: "assistant", content: turn.answer });
  }

  messages.push({ role: "user", content: query.trim() });
  return messages;
}
