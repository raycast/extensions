import type { Delta, Item, Thread, ThreadRecord, ThreadStream, Turn, TurnId } from "./protocol/types.ts";

export type ThreadEvent = NonNullable<ThreadRecord["event"]>;

/**
 * A thread as a front end shows it: the server's thread, folded forward
 * from a snapshot by each event, plus the streaming text of items that
 * have not settled yet.
 */
export type LiveText = { turn: TurnId; text: string };

export type Transcript = {
  id: string;
  thread: Thread | null;
  version: number;
  /**
   * Streaming text by item id. It can arrive before its item is recorded,
   * so it keeps its turn. A settled item replaces it.
   */
  live: Record<string, LiveText>;
};

export function fromSnapshot(stream: ThreadStream): Transcript {
  return { id: stream.id, thread: stream.thread ?? null, version: stream.version, live: {} };
}

/**
 * Folds one recorded event in. An event the transcript already holds is
 * skipped, and one this build cannot read still takes its version.
 */
export function applyRecord(t: Transcript, record: ThreadRecord): Transcript {
  if (record.version <= t.version) return t;
  const next = { ...t, version: record.version };
  const event = record.event;
  if (!event) return next;
  if (event.type === "thread_created") {
    next.thread = {
      id: t.id,
      project: event.project,
      title: event.title,
      provider: event.provider,
      model: event.model,
      permission_mode: event.permission_mode,
      archived: false,
      created_at: record.recorded_at,
      last_activity_at: record.recorded_at,
      turns: [],
      items: [],
      requests: [],
    };
    return next;
  }
  if (!next.thread) return next;
  const thread = { ...next.thread, last_activity_at: record.recorded_at };
  next.thread = thread;
  const turn = (id: TurnId, change: (turn: Turn) => Turn) => {
    thread.turns = thread.turns.map((x) => (x.id === id ? change(x) : x));
  };
  const item = (id: string, change: (item: Item) => Item) => {
    thread.items = thread.items.map((x) => (x.id === id ? change(x) : x));
  };
  switch (event.type) {
    case "thread_renamed":
      thread.title = event.title;
      break;
    case "thread_archived":
      thread.archived = true;
      break;
    case "thread_unarchived":
      thread.archived = false;
      break;
    case "permission_mode_set":
      thread.permission_mode = event.mode;
      break;
    case "model_set":
      thread.model = event.model;
      break;
    case "native_thread_bound":
      thread.native = { provider: event.provider, native: event.native };
      break;
    case "turn_queued":
      thread.turns = [
        ...thread.turns,
        {
          id: event.turn,
          ordinal: (thread.turns.at(-1)?.ordinal ?? 0) + 1,
          prompt: event.item,
          state: { phase: "queued" },
          interrupt_requested: false,
          ran: false,
          prompt_dropped: false,
        },
      ];
      thread.items = [
        ...thread.items,
        {
          id: event.item,
          turn: event.turn,
          content: { user_message: event.message },
          outcome: { status: "completed" },
        },
      ];
      break;
    case "turn_cancelled":
      turn(event.turn, (x) => {
        item(x.prompt, (p) => ({ ...p, outcome: { status: "interrupted" } }));
        return { ...x, state: { phase: "cancelled" } };
      });
      break;
    case "turn_starting":
      turn(event.turn, (x) => ({
        ...x,
        state: { phase: "starting" },
        settings: { provider: event.provider, model: event.model, permission_mode: event.permission_mode },
      }));
      break;
    case "turn_running":
      turn(event.turn, (x) => ({ ...x, state: { phase: "running" }, ran: true }));
      break;
    case "interrupt_requested":
      turn(event.turn, (x) => ({ ...x, interrupt_requested: true }));
      break;
    case "item_recorded":
      thread.items = [
        ...thread.items,
        { id: event.item, turn: event.turn, content: { provider: event.content }, outcome: event.outcome },
      ];
      if (event.outcome) next.live = without(next.live, event.item);
      break;
    case "item_closed":
      item(event.item, (x) => ({ ...x, outcome: event.outcome }));
      next.live = without(next.live, event.item);
      break;
    case "request_opened":
      thread.requests = [...thread.requests, { id: event.request, turn: event.turn, details: event.details }];
      break;
    case "request_resolved":
      thread.requests = thread.requests.map((x) =>
        x.id === event.request ? { ...x, resolution: event.resolution } : x,
      );
      break;
    case "usage_recorded":
      turn(event.turn, (x) => ({ ...x, usage: event.usage }));
      break;
    case "prompt_dropped":
      turn(event.turn, (x) => ({ ...x, prompt_dropped: true }));
      break;
    case "turn_finishing":
      turn(event.turn, (x) => ({ ...x, state: { phase: "finishing", outcome: event.outcome } }));
      break;
    case "turn_settled":
      turn(event.turn, (x) => ({
        ...x,
        state: {
          phase: "settled",
          outcome: x.state.phase === "finishing" ? x.state.outcome : { kind: "completed" },
          checkpoint: event.checkpoint,
        },
      }));
      break;
  }
  return next;
}

/** Adds streaming text to an item that has not settled. */
export function applyDelta(t: Transcript, delta: Delta): Transcript {
  if (delta.channel !== "assistant_text") return t;
  const settled = t.thread?.items.some((x) => x.id === delta.item && x.outcome);
  if (settled) return t;
  const text = (t.live[delta.item]?.text ?? "") + delta.text;
  return { ...t, live: { ...t.live, [delta.item]: { turn: delta.turn, text } } };
}

function without(live: Record<string, LiveText>, id: string): Record<string, LiveText> {
  if (!(id in live)) return live;
  const rest = { ...live };
  delete rest[id];
  return rest;
}

export function turnIsOver(turn: Turn): boolean {
  return turn.state.phase === "settled" || turn.state.phase === "cancelled";
}

/** Streaming text in a turn whose item is not recorded yet, oldest first. */
function pending(t: Transcript, turnId: TurnId): string[] {
  const recorded = new Set(t.thread?.items.map((x) => x.id));
  return Object.entries(t.live)
    .filter(([id, live]) => live.turn === turnId && !recorded.has(id))
    .map(([, live]) => live.text);
}

/** The agent's reply in one turn: its assistant messages, in order, then any still streaming. */
export function replyOf(t: Transcript, turnId: TurnId): string {
  const items = t.thread?.items.filter((x) => x.turn === turnId) ?? [];
  const recorded = items.map((x) =>
    "provider" in x.content && x.content.provider.kind === "assistant_message"
      ? x.content.provider.text || t.live[x.id]?.text
      : undefined,
  );
  return [...recorded, ...pending(t, turnId)].filter((text): text is string => Boolean(text)).join("\n\n");
}

/** A thread as Markdown, newest turns last, for Raycast's Detail view and for AI tools. */
export function toMarkdown(t: Transcript, lastTurns = Infinity): string {
  const thread = t.thread;
  if (!thread) return "_This session has not started yet._";
  const turns = thread.turns.slice(-lastTurns);
  const out: string[] = [`# ${thread.title}`];
  for (const turn of turns) {
    for (const item of thread.items.filter((x) => x.turn === turn.id)) {
      out.push(itemMarkdown(item, t.live[item.id]?.text));
    }
    out.push(...pending(t, turn.id));
    for (const request of thread.requests.filter((x) => x.turn === turn.id && !x.resolution)) {
      const d = request.details;
      out.push(
        d.kind === "approval"
          ? `> **Waiting for approval:** ${d.summary}`
          : `> **Waiting for an answer:** ${d.questions.map((q) => q.prompt).join(" ")}`,
      );
    }
    const note = turnNote(turn);
    if (note) out.push(`_${note}_`);
  }
  return out.filter(Boolean).join("\n\n");
}

function itemMarkdown(item: Item, live: string | undefined): string {
  if ("user_message" in item.content) return `**You:** ${item.content.user_message.text}`;
  const c = item.content.provider;
  switch (c.kind) {
    case "assistant_message":
      return c.text || live || "";
    case "reasoning":
      return "";
    case "command":
      return `\`$ ${c.command}\`${item.outcome?.status === "failed" ? " (failed)" : ""}`;
    case "file_change":
      return c.files.map((f) => `- ${f.change} \`${f.path}\``).join("\n");
    case "tool":
      return `_Used ${c.name}_`;
    case "plan":
      return `**Plan**\n\n${c.text}`;
    default:
      return live ?? "";
  }
}

function turnNote(turn: Turn): string | null {
  const s = turn.state;
  switch (s.phase) {
    case "queued":
      return "Queued.";
    case "starting":
    case "running":
      return turn.interrupt_requested ? "Stopping…" : "Working…";
    case "finishing":
    case "settled":
      if (s.outcome.kind === "failed") return `Failed: ${s.outcome.message}`;
      if (s.outcome.kind === "interrupted") return "Interrupted.";
      return null;
    case "cancelled":
      return "Cancelled before it started.";
  }
}
