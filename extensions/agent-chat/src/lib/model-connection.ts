import { streamChat } from "./chat-api.ts";
import type { ChatConfig } from "./model.ts";

/** Exercise the same authenticated SSE route as chat, without constructing a user session. */
export async function testModelConnection(
  profile: ChatConfig,
  signal: AbortSignal,
  request: typeof fetch = fetch,
) {
  const started = performance.now();
  let answered = false;
  for await (const event of streamChat(
    profile,
    [{ role: "user", content: "Reply only with OK." }],
    AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    request,
  )) {
    if (event.type === "delta" && event.content.trim()) answered = true;
  }
  if (!answered) throw new Error("The model returned no answer text.");
  return Math.round(performance.now() - started);
}
