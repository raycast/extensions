import { FileKitError } from "../errors";

export type ProviderId = "rules" | "raycast" | "ollama" | "openai";

export interface AiSettings {
  provider: ProviderId;
  sendContents: boolean;
  ollamaModel: string;
  ollamaUrl: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
}

/** A language model FileKit can ask. It only ever returns text; FileKit validates whatever comes back. */
export interface Completer {
  id: ProviderId;
  label: string;
  /** True when requests leave this Mac. */
  remote: boolean;
  complete(system: string, user: string, signal?: AbortSignal): Promise<string>;
}

export interface ProviderDeps {
  fetch?: typeof fetch;
  /** Raycast AI.ask, passed in so this module has no Raycast import. */
  raycastAsk?: (prompt: string, options: { creativity: "none"; signal?: AbortSignal }) => Promise<string>;
  raycastAvailable?: boolean;
}

export function isLocalUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".local");
  } catch {
    return false;
  }
}

async function postJson(
  f: typeof fetch,
  url: string,
  body: unknown,
  headers: Record<string, string>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await f(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw new FileKitError("aborted", "Cancelled");
    throw new FileKitError("command-failed", `Couldn't reach ${new URL(url).host}`, (error as Error).message);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new FileKitError(
      "command-failed",
      `${new URL(url).host} answered ${res.status}`,
      res.status === 401 ? "Check the API key in FileKit's preferences." : text.slice(0, 200),
    );
  }
  return (await res.json()) as Record<string, unknown>;
}

/** The model to use, or undefined for built-in rules. */
export function completerFor(settings: AiSettings, deps: ProviderDeps = {}): Completer | undefined {
  const f = deps.fetch ?? fetch;
  switch (settings.provider) {
    case "rules":
      return undefined;
    case "raycast": {
      const ask = deps.raycastAsk;
      if (!ask || deps.raycastAvailable === false)
        throw new FileKitError(
          "not-supported",
          "Raycast AI isn't available",
          "It needs Raycast Pro. Choose another option in FileKit's preferences.",
        );
      return {
        id: "raycast",
        label: "Raycast AI",
        remote: true,
        complete: (system, user, signal) => ask(`${system}\n\n${user}`, { creativity: "none", signal }),
      };
    }
    case "ollama":
      return {
        id: "ollama",
        label: `Ollama (${settings.ollamaModel})`,
        remote: !isLocalUrl(settings.ollamaUrl),
        complete: async (system, user, signal) => {
          const r = await postJson(
            f,
            `${settings.ollamaUrl.replace(/\/$/, "")}/api/chat`,
            {
              model: settings.ollamaModel,
              stream: false,
              format: "json",
              options: { temperature: 0 },
              messages: [
                { role: "system", content: system },
                { role: "user", content: user },
              ],
            },
            {},
            signal,
          ).catch((e: unknown) => {
            if (e instanceof FileKitError && e.message.startsWith("Couldn't reach"))
              throw new FileKitError(
                "command-failed",
                "Ollama isn't running",
                "Start Ollama, or choose another option in FileKit's preferences.",
              );
            throw e;
          });
          const content = (r.message as { content?: unknown } | undefined)?.content;
          if (typeof content !== "string") throw new FileKitError("command-failed", "Ollama gave an empty answer");
          return content;
        },
      };
    case "openai":
      return {
        id: "openai",
        label: settings.model,
        remote: !isLocalUrl(settings.baseUrl),
        complete: async (system, user, signal) => {
          const r = await postJson(
            f,
            `${settings.baseUrl.replace(/\/$/, "")}/chat/completions`,
            {
              model: settings.model,
              temperature: 0,
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: system },
                { role: "user", content: user },
              ],
            },
            settings.apiKey ? { Authorization: `Bearer ${settings.apiKey}` } : {},
            signal,
          );
          const choice = (r.choices as { message?: { content?: unknown } }[] | undefined)?.[0];
          if (typeof choice?.message?.content !== "string")
            throw new FileKitError("command-failed", "The service gave an empty answer");
          return choice.message.content;
        },
      };
  }
}

/** The first JSON object in a model's answer (models sometimes wrap it in prose or code fences). */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  if (start < 0) throw new FileKitError("command-failed", "The AI didn't return a plan");
  let depth = 0;
  let inString = false;
  for (let i = start; i < body.length; i += 1) {
    const c = body[i];
    if (inString) {
      if (c === "\\") i += 1;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(body.slice(start, i + 1));
        } catch {
          break;
        }
      }
    }
  }
  throw new FileKitError("command-failed", "The AI's answer wasn't valid JSON");
}
