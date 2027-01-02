import { literal, review } from "../ai-policy";
import type { Tool } from "@raycast/api";
import { executeAsk } from "../ask-cli";

type Input = {
  /** Ask CLI operation to inspect browser state or manage a run. */
  command: "spaces" | "tabs" | "extensions" | "models" | "sessions" | "list" | "status" | "wait" | "steer" | "resume" | "answer" | "cancel";
  /** Exact run ID returned by Ask for status, wait, steer, resume, answer or cancel. */
  runId?: string;
  /** For resume only. Enable only for explicitly requested changes. */
  allowChanges?: boolean;
  /** Required for steer, resume and answer. */
  text?: string;
  /** Optional named space for tabs, extensions or list. */
  space?: string;
};

const changes = ["steer", "resume", "answer", "cancel"];

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  prepare(input);
  return review(changes.includes(input.command)
    ? "Modify this Ask run and share its response with Raycast AI?"
    : "Share the requested Ask browser or run data with Raycast AI?", input);
};

export default async function askCommand(input: Input) {
  return executeAsk(prepare(input));
}

function prepare({ command, runId, text, space, allowChanges }: Input) {
  if (allowChanges !== undefined && (typeof allowChanges !== "boolean" || command !== "resume")) {
    throw new Error("Only resume accepts a change permission.");
  }
  const args: string[] = [command];
  if (changes.includes(command) || command === "wait" || command === "status") {
    if (!runId) throw new Error("Provide an Ask run ID.");
    args.push(literal(runId));
    if (command === "wait") args.push("--wait", "10");
    if (changes.includes(command) && command !== "cancel") {
      if (!text || /^[-@]/.test(text)) throw new Error("Provide inline text.");
      args.push(literal(text));
      if (command === "resume") {
        args.push("--wait", "10");
        if (!allowChanges) args.push("--read");
      }
    }
  } else if (["tabs", "extensions", "list"].includes(command)) {
    if (space) args.push("--space", literal(space));
  } else if (!["spaces", "models", "sessions"].includes(command)) throw new Error("Unsupported command.");
  return args;
}
