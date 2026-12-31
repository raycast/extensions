import { literal, objectArgument, review } from "../ai-policy";
import type { Tool } from "@raycast/api";
import { executeAsk } from "../ask-cli";

type Input = {
  /** Use tools to discover operations, attach to connect a tab, tool or repl to act, and close to end the session. */
  command: "tools" | "attach" | "tool" | "repl" | "close";
  /** Operation name for tools or tool, tab ID or active for attach, inline JavaScript for repl. */
  value?: string;
  /** Inline JSON object for tool. */
  parameters?: string;
  /** Exact Ask space name, only when the user specifies one. */
  space?: string;
  /** Required except for tools. Pick a fresh name per task and reuse only for that task. */
  session?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  prepare(input);
  return review(input.command === "tools" ? "Share Ask operation descriptions with Raycast AI?"
    : "Allow direct control of signed-in tabs? Scripts can read data and change sites.",
    { ...input, space: input.space ?? "Current space" });
};

export default async function askDirect(input: Input) {
  return executeAsk(prepare(input));
}

function prepare({ command, value, parameters, space, session }: Input) {
  if (!["tools", "attach", "tool", "repl", "close"].includes(command)) throw new Error("Unsupported command.");
  const args: string[] = [command];
  if (command !== "close") {
    if (value) args.push(literal(value));
    else if (command !== "tools") throw new Error("Provide an inline operation, tab or script.");
  }
  if (command === "tool" && parameters) args.push(objectArgument(parameters));
  if (command === "tool" || command === "repl") args.push("--timeout", "20");
  if (command !== "tools") {
    if (typeof session !== "string" || !/^[a-zA-Z0-9_-]{1,48}$/.test(session)) throw new Error("Provide a task session name.");
    args.push("--session", "raycast-" + session);
    if (space) args.push("--space", literal(space));
  }
  return args;
}
