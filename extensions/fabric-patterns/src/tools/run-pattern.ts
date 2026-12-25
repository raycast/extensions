import type { Tool } from "@raycast/api";
import { createHash } from "node:crypto";
import { buildArgv, isPlainName } from "../../lib/argv";
import { listNames } from "../../lib/loaders";
import { isRaycastAI, type ModelPair, runModel } from "../../lib/models";
import { runFabric } from "../../lib/runner";
import { modelLabel as pairLabel } from "../../lib/workflow";
import { canUseRaycastAI, runRaycastAI } from "../raycast-ai";
import { modelPinFor, prefs, systemPromptFor } from "../storage";

type Input = {
  /** The exact name of a fabric pattern, as list-patterns returns it, e.g. "summarize" or "extract_wisdom". */
  pattern: string;
  /** The text to run the pattern on. It is sent to fabric as plain text: a link in it is not fetched. */
  input: string;
};

export const MAX_TOOL_INPUT = 200_000;
export const MAX_TOOL_OUTPUT = 100_000;
/** How long a chat run may take; an object so a test can shorten it. */
export const toolLimits = { timeoutMs: 120_000 };

const modelLabel = (pin: ModelPair | undefined) => (pin ? pairLabel(pin.model, pin.vendor) : "fabric's default");
/**
 * The model a chat run uses: its pin, else the Default Model (a chat run is text, in Raycast; ISC-141.2). The
 * text goes in too, so a text too long for Raycast AI takes fabric's default, in the confirmation and the run alike.
 */
const chatModel = async (pattern: string, text: string) =>
  runModel(await modelPinFor(pattern), {
    defaultModel: prefs().defaultModel,
    aiAvailable: canUseRaycastAI(),
    input: { kind: "text", text },
    background: false,
    patternChars: isPlainName(pattern) ? systemPromptFor(pattern)?.length : undefined,
  });

/** The pattern's name as the run uses it, so the confirmation looks up the same pin. */
const nameOf = (i: Input) => (i.pattern ?? "").trim();

/** A digest, not the text: a declined confirmation of 200,000 characters isn't kept for the session. */
const askKey = (i: Input) => createHash("sha256").update(`${i.pattern}\u0000${i.input}`).digest("hex");
/** What each confirmation showed (the last 20), so the run can refuse a model that changed since. */
const confirmed = new Map<string, string>();
const remember = (key: string, label: string) => {
  confirmed.delete(key);
  confirmed.set(key, label);
  if (confirmed.size > 20) confirmed.delete(confirmed.keys().next().value!);
};
let running = false;

/** Raycast runs this before the tool: every run spends model tokens, so it always asks. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const text = input.input ?? "";
  const pattern = nameOf(input);
  const pin = await chatModel(pattern, text);
  remember(askKey(input), modelLabel(pin));
  return {
    info: [
      { name: "Pattern", value: pattern },
      { name: "Model", value: modelLabel(pin) },
      { name: "Input", value: `${text.length.toLocaleString()} characters` },
      { name: "Preview", value: text.length > 300 ? `${text.slice(0, 300)}…` : text },
      { name: "Sends", value: "This text to the model above, which uses its tokens" },
    ],
  };
};

/**
 * Raycast AI tool (ISC-126): runs one fabric pattern on the given text and returns the answer. The
 * pattern runs on its pinned model, else the Default Model preference (chatModel). Checked again
 * here (confirmation is not validation); one run at a time, at most two minutes and 100,000 characters.
 */
export default async function tool(input: Input): Promise<string> {
  const p = prefs();
  const pattern = nameOf(input);
  const text = input.input ?? "";
  if (!isPlainName(pattern)) throw new Error(`"${pattern}" isn't a pattern name.`);
  if (!text.trim()) throw new Error("There is no text to run the pattern on.");
  if (text.length > MAX_TOOL_INPUT)
    throw new Error(
      `That's ${text.length.toLocaleString()} characters; chat runs take at most ${MAX_TOOL_INPUT.toLocaleString()}. Use Run Fabric Pattern instead.`,
    );
  // Raycast asks before it runs a tool. This record only backs the model re-check: Raycast may run the
  // confirmation in another instance, or skip it once the user chose Always Allow, so none recorded is no refusal.
  const shown = confirmed.get(askKey(input));
  const pin = await chatModel(pattern, text);
  if (shown !== undefined && modelLabel(pin) !== shown)
    throw new Error(`The model changed since you confirmed (now ${modelLabel(pin)}). Ask again.`);
  if (running) throw new Error("A pattern is already running from chat. Wait for it to finish.");
  running = true;
  try {
    if (!(await listNames(p.fabricPath, "--listpatterns")).includes(pattern))
      throw new Error(`fabric has no pattern named ${pattern}.`);
    confirmed.delete(askKey(input));
    // Literal stdin, never classified: a link in chat is not scraped or transcribed.
    const spec = { pattern, input: { kind: "text" as const, text }, model: pin?.model, vendor: pin?.vendor };
    const h = isRaycastAI(pin)
      ? runRaycastAI(p.fabricPath, spec)
      : runFabric(p.fabricPath, buildArgv(spec), { stdin: text });
    const timer = setTimeout(() => h.abort(), toolLimits.timeoutMs);
    const r = await h.done.finally(() => clearTimeout(timer));
    if (r.aborted) throw new Error("The run took longer than two minutes and was stopped.");
    if (r.code !== 0) throw new Error(r.stderr.trim().split("\n")[0] || r.error || "fabric failed.");
    return r.stdout.length > MAX_TOOL_OUTPUT
      ? `${r.stdout.slice(0, MAX_TOOL_OUTPUT)}\n\n[Answer cut at ${MAX_TOOL_OUTPUT.toLocaleString()} characters.]`
      : r.stdout;
  } finally {
    running = false;
  }
}
