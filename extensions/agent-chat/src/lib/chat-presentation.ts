import { type Turn, responseStatus } from "./conversation.ts";
import type { ReplacementOutcome } from "./workflow.ts";

/** Return continues the conversation; only an active or interrupted request changes its meaning. */
export function conversationPrimaryAction({
  running,
  replacing,
  latest,
}: {
  running: boolean;
  replacing: boolean;
  latest?: Turn;
}): "stop" | "cancelReplacement" | "retry" | "compose" {
  if (running) return "stop";
  if (replacing) return "cancelReplacement";
  if (latest?.status === "error" || latest?.status === "stopped")
    return "retry";
  return "compose";
}

export function previewText(text: string, limit = 100): string {
  const characters = Array.from(text.replace(/\s+/g, " ").trim());
  return characters.length <= limit
    ? characters.join("")
    : `${characters.slice(0, limit - 1).join("")}…`;
}

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!<>|~]/g, "\\$&");
}

/** The default pane is for reading the answer, not for inspecting the request. */
export function answerMarkdown(
  turn: Turn,
  replacement?: ReplacementOutcome,
): string {
  const outcome = replacement?.turnId === turn.id ? replacement : undefined;
  return [
    turn.status === "streaming" ? turn.answer : closeCodeFence(turn.answer),
    turn.status === "streaming" && turn.answer ? "" : responseStatus(turn),
    turn.regenerationNotice
      ? `_${escapeMarkdown(turn.regenerationNotice)}_`
      : "",
    outcome?.status === "replaced" ? "_Selected text replaced._" : "",
    outcome?.status === "not-replaced"
      ? `**Not replaced.** ${escapeMarkdown(outcome.reason)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// A stopped stream can leave a code fence open. Close it for display only,
// so later questions do not accidentally become part of that code block.
function closeCodeFence(markdown: string): string {
  let fence: string | undefined;
  for (const line of markdown.split(/\r?\n/)) {
    const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!match) continue;
    const [, marker, rest] = match;
    if (!fence) {
      if (marker[0] !== "`" || !rest.includes("`")) fence = marker;
    } else if (
      marker[0] === fence[0] &&
      marker.length >= fence.length &&
      !rest.trim()
    ) {
      fence = undefined;
    }
  }
  return fence ? `${markdown}\n${fence}` : markdown;
}

function questionMarkdown(turn: Turn): string {
  // Source text can be very long; its full contents remain in Original Message.
  const question = turn.instructions
    ? previewText(turn.question, 200)
    : turn.question.trim();
  const quoted = escapeMarkdown(question).split(/\r?\n/).join("\n> ");
  return `> **You** · ${quoted}${turn.context ? "\n> \n> _Selected text attached_" : ""}`;
}

/** Display order never changes the chronological history sent to the model. */
export function conversationMarkdown(
  turns: readonly Turn[],
  replacement?: ReplacementOutcome,
  order: "oldest-first" | "newest-first" = "oldest-first",
): string {
  const ordered = order === "newest-first" ? [...turns].reverse() : turns;
  return (
    ordered
      .map((turn, index) => {
        const answer = answerMarkdown(turn, replacement);
        // A streaming code block must not absorb the older turns below it.
        const body =
          turn.status === "streaming" && index < ordered.length - 1
            ? closeCodeFence(answer)
            : answer;
        return [questionMarkdown(turn), body].filter(Boolean).join("\n\n");
      })
      // One quiet spacer paragraph gives turn boundaries more breathing room than
      // ordinary paragraphs. Blank Markdown lines alone collapse in native Detail.
      .join("\n\n&nbsp;\n\n")
  );
}

export function rowStatus(
  turn: Turn,
  replacement?: ReplacementOutcome,
): string | undefined {
  if (turn.status === "streaming")
    return !turn.answer && turn.hasReasoning ? "Thinking…" : "Generating…";
  if (turn.status === "error") return "Failed";
  if (turn.status === "stopped") return "Stopped";
  if (replacement?.turnId === turn.id)
    return replacement.status === "replaced" ? "Replaced" : "Not replaced";
  return undefined;
}
