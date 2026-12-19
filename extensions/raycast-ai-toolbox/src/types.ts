// Shared domain types for Raycast AI Toolbox.
// Adapted in spirit from Pocket AI (MIT). See NOTICE for attribution.

export interface Preferences {
  /** Securely stored by Raycast as a password preference. Never persisted to LocalStorage. */
  apiKey: string;
  baseUrl?: string;
  model: string;
  temperature?: string;
  systemPrompt?: string;
  maxContext?: string;
  timeout?: string;
}

export type Role = "system" | "user" | "assistant";

/** A single message on the wire to an OpenAI-compatible chat/completions endpoint. */
export interface ChatMessage {
  role: Role;
  content: string;
}

export type TurnStatus = "streaming" | "complete" | "stopped" | "error";

/**
 * One user question plus the assistant answer.
 *
 * IMPORTANT: `answer` holds ONLY the final assistant content. `reasoning` holds
 * the separately streamed `reasoning_content` and is NEVER merged into `answer`
 * nor re-sent back to the model.
 */
export interface Turn {
  id: number;
  query: string;
  answer: string;
  reasoning: string;
  model: string;
  status: TurnStatus;
  error?: string;
}

/** A single conversation. NEVER contains the API key or any secret. */
export interface Session {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  model: string;
  turns: Turn[];
}

/** Lightweight entry kept in the session index (recent-first). */
export interface SessionSummary {
  id: string;
  title: string;
  updatedAt: number;
  turnCount: number;
  model: string;
}
