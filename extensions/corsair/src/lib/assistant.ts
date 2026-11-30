import { randomUUID } from "node:crypto";

import { authorize, expireAccessToken, SignInRequiredError } from "./oauth";

// Corsair's own assistant runs on the hub's API server, not the MCP server. It takes the same
// sign-in as the commands, so it needs no Raycast AI and bills the workspace's Corsair credits.
const ASSISTANT_API = "https://auth.corsair.dev";

export class AssistantError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly topUpUrl?: string,
  ) {
    super(message);
    this.name = "AssistantError";
  }
}

export type AssistantEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; id: string; name: string; input?: unknown }
  | { type: "tool-done"; id: string; error?: string }
  | { type: "approval"; approvalId: string; toolCallId: string }
  | { type: "error"; message: string }
  | { type: "finish" };

async function post(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  const send = async () =>
    fetch(`${ASSISTANT_API}${path}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${await authorize()}`,
        "content-type": "application/json",
        accept: "text/event-stream, application/json",
      },
      body: JSON.stringify(body),
      signal,
    });
  let res = await send();
  if (res.status === 401) {
    // An access token the server stopped accepting: refresh once, then ask to sign in.
    await expireAccessToken();
    res = await send();
    if (res.status === 401)
      throw new SignInRequiredError("Corsair signed you out. Sign in again to use the assistant.");
  }
  return res;
}

async function refusal(res: Response): Promise<AssistantError> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; topUpUrl?: string };
  if (res.status === 404 && !body.error) {
    return new AssistantError("Corsair's assistant isn't open to Raycast on this server yet.", 404);
  }
  return new AssistantError(body.error ?? `The assistant didn't answer (${res.status}).`, res.status, body.topUpUrl);
}

/** A new chat on the link the person signed in with. */
export async function startChat(): Promise<string> {
  const res = await post("/assistant/threads", {});
  if (!res.ok) throw await refusal(res);
  const { id } = (await res.json()) as { id?: string };
  if (!id) throw new AssistantError("Corsair didn't start a chat.", res.status);
  return id;
}

export type TurnBody = { message: string } | { approvals: { id: string; approved: boolean; reason?: string }[] };

type Chunk = {
  type: string;
  delta?: string;
  toolCallId?: string;
  toolName?: string;
  input?: unknown;
  approvalId?: string;
  errorText?: string;
};

// The hub streams the AI SDK's UI message chunks as server-sent events.
function toEvent(chunk: Chunk): AssistantEvent | null {
  switch (chunk.type) {
    case "text-delta":
      return chunk.delta ? { type: "text", delta: chunk.delta } : null;
    case "tool-input-start":
    case "tool-input-available":
      return chunk.toolCallId
        ? { type: "tool", id: chunk.toolCallId, name: chunk.toolName ?? "tool", input: chunk.input }
        : null;
    case "tool-output-available":
      return chunk.toolCallId ? { type: "tool-done", id: chunk.toolCallId } : null;
    case "tool-input-error":
    case "tool-output-error":
      return chunk.toolCallId ? { type: "tool-done", id: chunk.toolCallId, error: chunk.errorText ?? "failed" } : null;
    case "tool-output-denied":
      return chunk.toolCallId ? { type: "tool-done", id: chunk.toolCallId, error: "not approved" } : null;
    case "tool-approval-request":
      return chunk.approvalId && chunk.toolCallId
        ? { type: "approval", approvalId: chunk.approvalId, toolCallId: chunk.toolCallId }
        : null;
    case "error":
      return { type: "error", message: chunk.errorText ?? "The assistant hit an error." };
    case "finish":
      return { type: "finish" };
    default:
      return null;
  }
}

/** Sends one turn (a question, or answers to approvals) and yields what the assistant does as it streams. */
export async function* streamTurn(
  threadId: string,
  body: TurnBody,
  signal?: AbortSignal,
): AsyncGenerator<AssistantEvent> {
  const payload =
    "message" in body
      ? {
          threadId,
          message: { id: randomUUID(), role: "user", parts: [{ type: "text", text: body.message }] },
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }
      : { threadId, approvals: body.approvals };
  const res = await post("/assistant/chat", payload, signal);
  if (!res.ok || !res.body) throw await refusal(res);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.search(/\r?\n\r?\n/)) >= 0) {
      const event = buffer.slice(0, cut);
      buffer = buffer.slice(cut).replace(/^\r?\n\r?\n/, "");
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (!data || data === "[DONE]") continue;
      let chunk: Chunk;
      try {
        chunk = JSON.parse(data) as Chunk;
      } catch {
        continue;
      }
      const mapped = toEvent(chunk);
      if (mapped) yield mapped;
    }
  }
}

/** "search" reads as "Searching your apps"; an unknown tool keeps its own name. */
export function toolLabel(name: string): string {
  const bare = name.replace(/^(mcp__)?(corsair[_-])?/i, "");
  const known: Record<string, string> = {
    search: "Searching your apps",
    read_data: "Reading your apps",
    run_script: "Working in your apps",
    list_operations: "Looking up what your apps can do",
    get_schema: "Checking an action's inputs",
    list_integrations: "Checking your connected apps",
    get_connect_link: "Getting a connect link",
    get_job: "Waiting for a job",
    my_items: "Reading your items",
    create_item: "Adding an item",
    memory_search: "Recalling your memories",
    memory_create: "Saving a memory",
    view_routines: "Reading your routines",
    update_routine: "Setting up a routine",
    upload_file: "Adding a file",
    open_attachment: "Opening an attachment",
  };
  return known[bare] ?? `Using ${bare.replace(/_/g, " ")}`;
}
