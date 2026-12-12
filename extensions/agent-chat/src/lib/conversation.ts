import type { Message } from "./chat-api.ts";
import type { TokenUsage } from "./model.ts";
import { type CostEstimate, type CostRange, formatCost } from "./billing.ts";

export type Turn = Readonly<{
  id: string;
  question: string;
  context?: string;
  answer: string;
  hasReasoning: boolean;
  status: "streaming" | "complete" | "stopped" | "error";
  model: string;
  endpointHost?: string;
  error?: string;
  elapsedMs?: number;
  usage?: TokenUsage;
  estimatedCost?: CostEstimate;
  regenerationNotice?: string;
  instructions?: string;
}>;

export type RequestSummary = Pick<
  Turn,
  "model" | "endpointHost" | "status" | "usage" | "elapsedMs" | "estimatedCost"
>;

export function requestSummary(turn: Turn): RequestSummary {
  const { model, endpointHost, status, usage, elapsedMs, estimatedCost } = turn;
  return { model, endpointHost, status, usage, elapsedMs, estimatedCost };
}

export type SessionStats = Readonly<{
  requests: number;
  reported: number;
  priced: number;
  input: number;
  output: number;
  total: number;
  estimatedCost: CostRange;
  elapsedMs: number;
}>;
export const EMPTY_STATS: SessionStats = {
  requests: 0,
  reported: 0,
  priced: 0,
  input: 0,
  output: 0,
  total: 0,
  estimatedCost: { min: 0, max: 0 },
  elapsedMs: 0,
};

export function recordRequest(stats: SessionStats, turn: Turn): SessionStats {
  return {
    requests: stats.requests + 1,
    reported: stats.reported + (turn.usage ? 1 : 0),
    priced: stats.priced + (turn.estimatedCost === undefined ? 0 : 1),
    input: stats.input + (turn.usage?.input ?? 0),
    output: stats.output + (turn.usage?.output ?? 0),
    total: stats.total + (turn.usage?.total ?? 0),
    estimatedCost: {
      min: stats.estimatedCost.min + (turn.estimatedCost?.min ?? 0),
      max: stats.estimatedCost.max + (turn.estimatedCost?.max ?? 0),
    },
    elapsedMs: stats.elapsedMs + (turn.elapsedMs ?? 0),
  };
}

export type TurnInput = Pick<Turn, "question" | "context" | "instructions">;

export function messageText({ question, context }: TurnInput): string {
  return context ? `${question}\n\nSelected text:\n${context}` : question;
}

export function buildMessages(
  systemPrompt: string | undefined,
  history: readonly Turn[],
  current: TurnInput,
): Message[] {
  const messages: Message[] = [];
  const instructions = [systemPrompt?.trim(), current.instructions?.trim()]
    .filter(Boolean)
    .join("\n\n");
  if (instructions) messages.push({ role: "system", content: instructions });
  for (const turn of history) {
    if (turn.status !== "complete") continue;
    messages.push(
      { role: "user", content: messageText(turn) },
      { role: "assistant", content: turn.answer },
    );
  }
  messages.push({ role: "user", content: messageText(current) });
  return messages;
}

export function transcript(turns: readonly Turn[]): string {
  return turns
    .map((turn) =>
      [
        `## You\n\n${messageText(turn)}`,
        `## AI (${turn.model})\n\n${turn.answer || "_(No answer)_"}`,
        responseStatus(turn),
      ]
        .filter(Boolean)
        .join("\n\n"),
    )
    .join("\n\n---\n\n");
}

export function requestMetrics(turn: RequestSummary): string {
  if (turn.status === "streaming") return "";
  const usage = turn.usage;
  return [
    `**Model:** ${turn.model}${turn.endpointHost ? ` · ${turn.endpointHost}` : ""}`,
    `**Status:** ${turn.status === "error" ? "Failed" : turn.status === "stopped" ? "Stopped" : "Complete"}`,
    `**Elapsed:** ${((turn.elapsedMs ?? 0) / 1000).toFixed(1)} s`,
    usage
      ? `**Tokens:** ${usage.input.toLocaleString()} input · ${usage.output.toLocaleString()} output · ${usage.total.toLocaleString()} total${usage.cachedInput === undefined ? "" : ` (${usage.cachedInput.toLocaleString()} cached input)`}`
      : "**Tokens:** Not reported by endpoint",
    `**Estimated cost:** ${formatCost(turn.estimatedCost)}${turn.estimatedCost?.source === "deepseek-published" ? " (published off-peak/peak rates; actual billing may differ)" : ""}`,
  ].join("\n\n");
}

export function sessionMetrics(stats: SessionStats): string {
  const tokens = stats.reported
    ? `${stats.total.toLocaleString()} (${stats.input.toLocaleString()} input / ${stats.output.toLocaleString()} output)`
    : "Unavailable";
  return `# Session usage\n\n${stats.requests} request attempt(s) · ${(stats.elapsedMs / 1000).toFixed(1)} s total\n\n**Reported tokens:** ${tokens} · ${stats.reported}/${stats.requests} attempts reported usage\n\n**Estimated cost:** ${formatCost(stats.priced ? stats.estimatedCost : undefined)} · ${stats.priced}/${stats.requests} attempts priced\n\n_Estimates use configured USD prices or published DeepSeek price ranges, not actual invoices. Regenerated and failed requests count toward the session total; missing usage is not treated as free._`;
}

export function responseStatus(turn: Turn): string {
  switch (turn.status) {
    case "streaming":
      if (turn.answer) return "_Generating…_";
      return turn.hasReasoning ? "_Thinking…_" : "_Waiting for response…_";
    case "stopped":
      return "_Stopped. Partial output is not included in subsequent context._";
    case "error":
      return `**Request failed:** ${turn.error ?? "Unknown error"}`;
    case "complete":
      return "";
  }
}
