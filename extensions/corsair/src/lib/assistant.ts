import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { basename, extname } from "node:path";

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

type Request = {
  method?: "GET" | "POST";
  body?: string | Buffer;
  contentType?: string;
  headers?: Record<string, string>;
};

async function request(path: string, req: Request = {}, signal?: AbortSignal): Promise<Response> {
  const send = async () =>
    fetch(`${ASSISTANT_API}${path}`, {
      method: req.method ?? "GET",
      headers: {
        authorization: `Bearer ${await authorize()}`,
        accept: "text/event-stream, application/json",
        ...(req.contentType ? { "content-type": req.contentType } : {}),
        ...req.headers,
      },
      body: req.body,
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

const post = (path: string, body: unknown, signal?: AbortSignal) =>
  request(path, { method: "POST", body: JSON.stringify(body), contentType: "application/json" }, signal);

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

// What the assistant can read, by extension. The hub checks the type against the bytes again.
const TEXT = "text/plain";
const FILE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ...Object.fromEntries(
    [".txt", ".log", ".tsv", ".yaml", ".yml", ".xml", ".html", ".htm", ".ics", ".vtt", ".srt"].map((ext) => [
      ext,
      TEXT,
    ]),
  ),
};

export const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

/** A file uploaded for the chat; a message refers to it by `url`, never by its bytes. */
export type Attachment = { id: string; url: string; mediaType: string; filename: string; size: number };

/** Why Corsair can't take this file, or undefined when it can. */
export async function attachmentProblem(path: string): Promise<string | undefined> {
  const name = basename(path);
  if (!FILE_TYPES[extname(path).toLowerCase()]) return `${name} isn't an image, PDF or text file.`;
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) return `${name} isn't a file.`;
  if (info.size === 0) return `${name} is empty.`;
  if (info.size > MAX_ATTACHMENT_BYTES) return `${name} is over 25 MB.`;
  return undefined;
}

/** Uploads one file for the chat. Where the link has Corsair Files, Corsair saves it there too. */
export async function uploadAttachment(path: string): Promise<Attachment> {
  const problem = await attachmentProblem(path);
  if (problem) throw new AssistantError(problem, 400);
  const res = await request("/assistant/files", {
    method: "POST",
    body: await readFile(path),
    contentType: FILE_TYPES[extname(path).toLowerCase()],
    headers: { "x-file-name": encodeURIComponent(basename(path)) },
  });
  if (!res.ok) throw await refusal(res);
  return (await res.json()) as Attachment;
}

export type ChatSummary = { id: string; title: string; status: string; updatedAt: string };

/** The chats on the link the person signed in with, newest first, including ones started in Corsair. */
export async function listChats(): Promise<ChatSummary[]> {
  const res = await request("/assistant/threads");
  if (!res.ok) throw await refusal(res);
  return ((await res.json()) as { threads?: ChatSummary[] }).threads ?? [];
}

/** One step of a past answer, as Corsair saved it (an AI SDK UI message part). */
type StoredPart = {
  type: string;
  text?: string;
  filename?: string;
  toolCallId?: string;
  toolName?: string;
  state?: string;
  input?: unknown;
  errorText?: string;
  approval?: { id?: string };
};
type StoredMessage = { id: string; role: string; parts: StoredPart[] };

export type PastStep = { id: string; name: string; input?: unknown; done: boolean; error?: string };
export type PastTurn = {
  id: string;
  question: string;
  files: string[];
  answer: string;
  steps: PastStep[];
  approvals: { approvalId: string; toolCallId: string }[];
};

/** A saved chat as turns: each question with everything the assistant did after it. */
export function pastTurns(messages: StoredMessage[]): PastTurn[] {
  const turns: PastTurn[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      turns.push({
        id: m.id,
        question: m.parts.flatMap((p) => (p.type === "text" && p.text ? [p.text] : [])).join("\n\n"),
        files: m.parts.flatMap((p) => (p.type === "file" ? [p.filename ?? "file"] : [])),
        answer: "",
        steps: [],
        approvals: [],
      });
      continue;
    }
    if (m.role !== "assistant") continue;
    // A greeting before any question still shows, under an empty question.
    if (turns.length === 0) turns.push({ id: m.id, question: "", files: [], answer: "", steps: [], approvals: [] });
    const turn = turns[turns.length - 1];
    for (const p of m.parts) {
      if (p.type === "text" && p.text) {
        turn.answer = turn.answer ? `${turn.answer}\n\n${p.text}` : p.text;
      } else if ((p.type.startsWith("tool-") || p.type === "dynamic-tool") && p.toolCallId) {
        const name = p.type === "dynamic-tool" ? (p.toolName ?? "tool") : p.type.slice("tool-".length);
        const error =
          p.state === "output-error"
            ? (p.errorText ?? "failed")
            : p.state === "output-denied"
              ? "not approved"
              : undefined;
        const done = p.state === "output-available" || p.state === "approval-responded" || error !== undefined;
        turn.steps.push({ id: p.toolCallId, name, input: p.input, done, error });
        if (p.state === "approval-requested" && p.approval?.id) {
          turn.approvals.push({ approvalId: p.approval.id, toolCallId: p.toolCallId });
        }
      }
    }
  }
  return turns;
}

/** One past chat: its state and its turns, ready to continue. */
export async function openChat(id: string): Promise<{ status: string; error: string | null; turns: PastTurn[] }> {
  const res = await request(`/assistant/threads/${encodeURIComponent(id)}/messages`);
  if (!res.ok) throw await refusal(res);
  const body = (await res.json()) as { thread: { status: string; error: string | null }; messages: StoredMessage[] };
  return { status: body.thread.status, error: body.thread.error, turns: pastTurns(body.messages) };
}

export type TurnBody =
  /** `id` names the message; sending it again with the same id replaces it rather than asking twice. */
  | { message: string; files?: Attachment[]; id?: string }
  | { approvals: { id: string; approved: boolean; reason?: string }[] }
  | { retry: true };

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

function messageParts(text: string, files: Attachment[] = []) {
  const parts: unknown[] = text ? [{ type: "text", text }] : [];
  for (const f of files) parts.push({ type: "file", mediaType: f.mediaType, filename: f.filename, url: f.url });
  return parts;
}

/** Sends one turn (a question, answers to approvals, or a retry) and yields what the assistant does as it streams. */
export async function* streamTurn(
  threadId: string,
  body: TurnBody,
  signal?: AbortSignal,
): AsyncGenerator<AssistantEvent> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const payload =
    "message" in body
      ? {
          threadId,
          message: { id: body.id ?? randomUUID(), role: "user", parts: messageParts(body.message, body.files) },
          timeZone,
        }
      : "retry" in body
        ? { threadId, retry: true, timeZone }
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
    memory_update: "Updating a memory",
    memory_delete: "Forgetting a memory",
    view_routines: "Reading your routines",
    update_routine: "Setting up a routine",
    upload_file: "Adding a file",
    open_attachment: "Opening an attachment",
  };
  return known[bare] ?? `Using ${bare.replace(/_/g, " ")}`;
}
