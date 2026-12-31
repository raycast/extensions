import { checkFiles, literal, objectArgument, review } from "../ai-policy";
import type { Tool } from "@raycast/api";
import { executeAsk } from "../ask-cli";

type Input = {
  /** Complete standalone task including expected result. */
  prompt: string;
  /** Only enable for actions the user explicitly requested that require typing or changes. */
  allowChanges?: boolean;
  /** Absolute HTTP or HTTPS URLs without embedded credentials. */
  urls?: string[];
  /** Only share a tab when requested. Use active or a tab ID. */
  tabs?: string[];
  /** Only when named by the user. */
  space?: string;
  /** Inline context text up to 32 KiB, without a leading - or @. */
  context?: string;
  /** Absolute paths explicitly supplied by the user for attachment. */
  files?: string[];
  /** Inline JSON schema for structured output. */
  schema?: string;
  /** Set true to enable Ask research mode. */
  research?: boolean;
  /** Leave model settings unset unless requested. */
  model?: string;
  /** Provider identifier from Ask’s model list, only if requested. */
  provider?: string;
  /** Reasoning effort level supported by the selected model. */
  effort?: string;
  /** Fallback model IDs in order of preference, or ["none"] to disable fallback. */
  fallback?: string[];
  /** Task timeout in whole seconds, from 1 to 3600. */
  timeoutSeconds?: number;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  await prepare(input);
  return review(input.allowChanges
    ? "Allow changes on signed-in sites and share results with Raycast AI?"
    : "Send this read-only task to Ask and share results with Raycast AI?",
    { ...input, space: input.space ?? "Current space", provider: input.provider ?? "Ask default" });
};

export default async function askBrowser(input: Input) {
  return executeAsk(await prepare(input));
}

async function prepare(input: Input) {
  for (const flag of [input.allowChanges, input.research]) {
    if (flag !== undefined && typeof flag !== "boolean") throw new Error("Expected a boolean option.");
  }
  for (const values of [input.urls, input.tabs, input.files, input.fallback]) {
    if (values !== undefined && (!Array.isArray(values) || values.length > 10)) throw new Error("Provide up to ten items per option.");
  }
  for (const url of input.urls ?? []) {
    const parsed = URL.canParse(literal(url)) ? new URL(url) : undefined;
    if (!parsed || !["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error("Provide HTTP or HTTPS URLs without embedded credentials.");
    }
  }
  if (input.files) await checkFiles(input.files);
  if (input.timeoutSeconds !== undefined && (!Number.isInteger(input.timeoutSeconds) || input.timeoutSeconds < 1 || input.timeoutSeconds > 3600)) {
    throw new Error("Timeout must be between 1 and 3600 seconds.");
  }
  const args = ["run", literal(input.prompt), "--wait", "10"];
  if (!input.allowChanges) args.push("--read");
  if (input.research) args.push("--research");
  if (input.schema) args.push("--schema", objectArgument(input.schema));
  if (input.timeoutSeconds) args.push("--timeout", String(input.timeoutSeconds));
  for (const key of ["space", "context", "model", "provider", "effort"] as const) {
    const value = input[key];
    if (value) args.push("--" + key, literal(value));
  }
  for (const [flag, values] of [["url", input.urls], ["tab", input.tabs], ["file", input.files], ["fallback", input.fallback]] as const) {
    for (const value of values ?? []) args.push("--" + flag, literal(value));
  }
  return args;
}
