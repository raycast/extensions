import { randomUUID } from "node:crypto";
import { type Message, type StreamEvent, streamChat } from "./chat-api.ts";
import { estimateRequestCost } from "./billing.ts";
import {
  type RequestSummary,
  type SessionStats,
  type Turn,
  type TurnInput,
  buildMessages,
  EMPTY_STATS,
  recordRequest,
  requestSummary,
} from "./conversation.ts";
import { type ChatConfig, modelId } from "./model.ts";

export type SessionSnapshot = Readonly<{
  turns: readonly Turn[];
  stats: SessionStats;
  lastRequest?: RequestSummary;
  running: boolean;
}>;
export type RequestOptions = Omit<TurnInput, "question"> & {
  profile: ChatConfig;
};
type Transport = (
  config: ChatConfig,
  messages: Message[],
  signal: AbortSignal,
) => AsyncIterable<StreamEvent>;

// The session owns its in-memory history, request lifecycle and usage accounting.
// Raycast and React are adapters; the transport is independently testable.
export class ChatSession {
  private snapshot: SessionSnapshot = {
    turns: [],
    stats: EMPTY_STATS,
    running: false,
  };
  private readonly listeners = new Set<() => void>();
  private active: AbortController | undefined;
  private readonly transport: Transport;

  constructor(transport: Transport = streamChat) {
    this.transport = transport;
  }

  get hasCompletedTurn(): boolean {
    return this.snapshot.turns.some((turn) => turn.status === "complete");
  }

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private commit(snapshot: SessionSnapshot) {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }

  send(question: string, options: RequestOptions): Promise<Turn | undefined> {
    return this.execute(question, options);
  }

  regenerateLast(
    expectedId: string,
    profile: ChatConfig,
  ): Promise<Turn | undefined> {
    const last = this.snapshot.turns.at(-1);
    if (!last || last.id !== expectedId) return Promise.resolve(undefined);
    return this.execute(
      last.question,
      { profile, instructions: last.instructions, context: last.context },
      last,
    );
  }

  private async execute(
    question: string,
    { profile, instructions, context }: RequestOptions,
    replacement?: Turn,
  ): Promise<Turn | undefined> {
    if (!question.trim() || this.active) return;
    const previous = this.snapshot.turns;
    const prefix = replacement ? previous.slice(0, -1) : previous;
    const controller = new AbortController();
    const start = performance.now();
    let turn: Turn = {
      id: randomUUID(),
      question,
      context,
      instructions,
      answer: "",
      hasReasoning: false,
      model: profile.model.trim(),
      status: "streaming",
    };
    this.active = controller;
    this.commit({
      ...this.snapshot,
      turns: [...prefix, turn],
      lastRequest: requestSummary(turn),
      running: true,
    });
    let lastUpdate = -Infinity;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const flush = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      lastUpdate = performance.now();
      this.commit({
        ...this.snapshot,
        turns: [...prefix, turn],
        lastRequest: requestSummary(turn),
      });
    };
    const publish = () => {
      const wait = 40 - (performance.now() - lastUpdate);
      if (wait <= 0) flush();
      else if (timer === undefined) timer = setTimeout(flush, wait);
    };

    try {
      turn = {
        ...turn,
        model: modelId(profile),
        endpointHost: new URL(profile.endpoint).host,
      };
      for await (const event of this.transport(
        profile,
        buildMessages(profile.systemPrompt, prefix, turn),
        controller.signal,
      )) {
        controller.signal.throwIfAborted();
        if (event.type === "delta") {
          // Retain only the thinking status, never the provider's reasoning text.
          const hasReasoning = turn.hasReasoning || Boolean(event.reasoning);
          if (!event.content && hasReasoning === turn.hasReasoning) continue;
          turn = {
            ...turn,
            answer: turn.answer + event.content,
            hasReasoning,
          };
          publish();
        } else {
          turn = {
            ...turn,
            usage: event.usage,
            estimatedCost: estimateRequestCost(event.usage, profile),
          };
          publish();
        }
      }
      controller.signal.throwIfAborted();
      if (!turn.answer.trim())
        throw new Error("The model returned no text answer.");
      turn = { ...turn, status: "complete" };
    } catch (error) {
      turn = controller.signal.aborted
        ? { ...turn, status: "stopped" }
        : {
            ...turn,
            status: "error",
            error: error instanceof Error ? error.message : String(error),
          };
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      turn = {
        ...turn,
        elapsedMs: performance.now() - start,
      };
      // A failed regeneration must not erase a previously valid answer or its context.
      const visibleTurn =
        replacement?.status === "complete" && turn.status !== "complete"
          ? {
              ...replacement,
              regenerationNotice:
                turn.status === "stopped"
                  ? "Regeneration stopped. Previous answer retained."
                  : `Regeneration failed: ${turn.error}. Previous answer retained.`,
            }
          : turn;
      this.active = undefined;
      this.commit({
        turns: [...prefix, visibleTurn],
        stats: recordRequest(this.snapshot.stats, turn),
        lastRequest: requestSummary(turn),
        running: false,
      });
    }
    return turn;
  }

  stop = () => this.active?.abort();

  reset = () => {
    if (this.active) return false;
    this.commit({ turns: [], stats: EMPTY_STATS, running: false });
    return true;
  };
}
