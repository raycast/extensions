// Server-Sent Events (SSE) parsing for OpenAI-compatible chat completions.
// Adapted from Pocket AI (MIT) `src/lib/stream.ts`, extended to separate
// `reasoning_content` (DeepSeek-R1 style) from the final answer.

export interface StreamDelta {
  /** Final answer content token. */
  content?: string;
  /** Reasoning/chain-of-thought token, kept separate from `content`. */
  reasoning?: string;
  /** True when the provider stopped early because of the output limit. */
  truncated?: boolean;
}

interface CompletionChoice {
  delta?: {
    content?: string | null;
    reasoning_content?: string | null;
    refusal?: string | null;
  };
  finish_reason?: string | null;
}

interface CompletionChunk {
  error?: { message?: string };
  choices?: CompletionChoice[];
}

/**
 * Parse a single SSE `data:` payload (JSON) into a StreamDelta.
 * Throws when the provider reports an inline error or the JSON is invalid.
 */
export function parseChunk(raw: string): StreamDelta {
  let payload: CompletionChunk;
  try {
    payload = JSON.parse(raw) as CompletionChunk;
  } catch {
    throw new Error("The provider sent invalid streaming JSON.");
  }
  if (payload.error) {
    throw new Error(
      payload.error.message || "The provider reported a streaming error.",
    );
  }
  const choice = payload.choices?.[0];
  const delta: StreamDelta = {};
  const content = choice?.delta?.content ?? choice?.delta?.refusal;
  if (typeof content === "string" && content.length > 0) {
    delta.content = content;
  }
  const reasoning = choice?.delta?.reasoning_content;
  if (typeof reasoning === "string" && reasoning.length > 0) {
    delta.reasoning = reasoning;
  }
  if (choice?.finish_reason === "length") {
    delta.truncated = true;
  }
  return delta;
}

/**
 * Incremental SSE accumulator. Feed raw decoded text via `push`, then call
 * `flush` at stream end. `onDelta` is invoked for every complete data event.
 * This is intentionally decoupled from fetch/network so it can be unit tested.
 */
export function createSSEAccumulator(onDelta: (delta: StreamDelta) => void): {
  push: (text: string) => void;
  flush: () => void;
  readonly done: boolean;
} {
  let buffer = "";
  let dataLines: string[] = [];
  let done = false;

  function dispatch(): void {
    if (dataLines.length === 0) return;
    const event = dataLines.join("\n");
    dataLines = [];
    if (event.trim() === "[DONE]") {
      done = true;
      return;
    }
    onDelta(parseChunk(event));
  }

  function handleLine(line: string): void {
    const value = line.replace(/\r$/, "");
    if (value === "") {
      dispatch();
    } else if (value.startsWith("data:")) {
      dataLines.push(value.slice(5).replace(/^ /, ""));
    }
    // Other SSE fields (id:, event:, comments) are ignored.
  }

  return {
    push(text: string): void {
      buffer += text;
      let end: number;
      while ((end = buffer.indexOf("\n")) !== -1) {
        handleLine(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (done) {
          buffer = "";
          return;
        }
      }
    },
    flush(): void {
      if (buffer) {
        handleLine(buffer);
        buffer = "";
      }
      if (!done) dispatch();
    },
    get done(): boolean {
      return done;
    },
  };
}

/** Consume a fetch Response body stream and dispatch deltas. */
export async function readSSE(
  body: ReadableStream<Uint8Array>,
  onDelta: (delta: StreamDelta) => void,
  signal?: AbortSignal,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const acc = createSSEAccumulator(onDelta);
  const onAbort = () => {
    void reader.cancel();
  };
  if (signal) {
    if (signal.aborted) reader.cancel();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  try {
    while (!acc.done) {
      const { value, done } = await reader.read();
      if (value) acc.push(decoder.decode(value, { stream: !done }));
      if (done) {
        acc.flush();
        break;
      }
    }
  } finally {
    if (signal) signal.removeEventListener("abort", onAbort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
