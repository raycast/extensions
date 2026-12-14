import type { Session } from "./protocol.js";
import type { HcTerminal } from "./herdr.js";

export type ComposerState =
  { kind: "blocked"; hint: string } | { kind: "review"; hint: string } | { kind: "queue" | "send"; hint: string };

export function nativeComposer(session: Session | undefined, live: boolean): ComposerState {
  if (!live)
    return { kind: "blocked", hint: "Bridge unavailable. Your draft stays on this Mac; reconnect before sending." };
  if (!session || session.revoked)
    return {
      kind: "blocked",
      hint: "This session is no longer available. Choose another session or connect the Agent again.",
    };
  if (session.uncertainMessageId)
    return { kind: "blocked", hint: "Check the uncertain result in the original Agent before resuming the queue." };
  if (!session.online)
    return { kind: "blocked", hint: "Agent offline. Your draft is kept; reconnect the original Agent before sending." };
  if (!session.capabilities.send)
    return { kind: "blocked", hint: "This Agent connection cannot receive messages. Your draft is kept." };
  switch (session.status) {
    case "ready":
      return { kind: "send", hint: "Draft a message · Enter to send · ⌘N for multiline" };
    case "busy":
      return { kind: "queue", hint: "Agent working · Enter to queue · ⌘N for multiline" };
    case "waiting":
      return { kind: "queue", hint: "Agent waiting · Enter to queue · Review pending requests below" };
    default:
      return {
        kind: "blocked",
        hint: "Check the original Agent and refresh its status before sending. Your draft is kept.",
      };
  }
}

export function terminalComposer(terminal: HcTerminal | undefined, available: boolean): ComposerState {
  if (!available || !terminal) return { kind: "blocked", hint: "Local draft · Reconnect and review before sending" };
  if (!terminal.reported)
    return { kind: "blocked", hint: "Unreported program · Review terminal input before submitting" };
  switch (terminal.status?.state) {
    case "idle":
    case "done":
      return { kind: "send", hint: "Draft a message · Enter to send · ⌘N for multiline…" };
    case "blocked":
      return { kind: "review", hint: "Task draft kept · Enter reviews current prompt · ⌘N compose" };
    case "working":
      return { kind: "blocked", hint: "Agent working · Draft kept · ⌘N multiline" };
    default:
      return { kind: "blocked", hint: "Agent not ready · Check the terminal · Draft kept" };
  }
}

// View-owned, bounded by the rows still displayed. IDs alone are insufficient
// for streamed replies, and HC mutates a turn in place as output arrives.
export class RowCache {
  private readonly rows = new Map<
    string,
    { source: string; variant: string; title: string; markdown: string; time: string }
  >();
  retain(ids: Set<string>) {
    for (const key of this.rows.keys()) if (!ids.has(key)) this.rows.delete(key);
  }
  get(id: string, source: string, variant: string, format: () => string, at?: number) {
    const old = this.rows.get(id);
    if (old && old.source === source && old.variant === variant) return old;
    const row = {
      source,
      variant,
      title: source
        .replace(/^ {0,3}#{1,6} +/, "")
        .replace(/\s+/g, " ")
        .slice(0, 100),
      markdown: format(),
      time: at === undefined ? "" : new Date(at).toLocaleString(),
    };
    this.rows.set(id, row);
    return row;
  }
}
