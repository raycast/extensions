import { randomUUID } from "node:crypto";

import { LocalStorage } from "@raycast/api";

import { authorize, expireAccessToken, MCP_URL, SignInRequiredError } from "./oauth";
import { readReply } from "./rpc";

/** A refusal or failure Corsair reported, in its own words. */
export class CorsairError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly ref?: string,
  ) {
    // The reference goes in the message, so every toast and error view shows it for support.
    super(ref ? `${message} (ref ${ref})` : message);
    this.name = "CorsairError";
  }
}

/** The link has no Corsair repo, which is where memories and uploaded files are kept. Most accounts don't have one yet. */
export class NeedsRepoError extends CorsairError {
  constructor() {
    super(
      "Memories and uploaded files are kept in a Corsair repo, and your account doesn't have one on this link yet. Search, apps and @corsair work without it.",
      "no_repo",
    );
    this.name = "NeedsRepoError";
  }
}

// What the runtime says when a repo tool reaches a link without a repo (apps/cloud-runtime/src/tools/repo-only.mjs).
const NO_REPO = /has no Corsair repo|connect a repo/i;

const textOf = (content: { type: string; text?: string }[] | undefined) =>
  (content ?? [])
    .filter((c) => c.type === "text" && c.text)
    .map((c) => c.text)
    .join("\n")
    .trim();

// Corsair groups calls into conversations. One per day keeps Raycast's calls together
// instead of opening a new conversation on every call.
const CHAT_KEY = "corsair-chat-v1";

async function chatArgs(): Promise<Record<string, string>> {
  const today = new Date().toISOString().slice(0, 10);
  const saved = await LocalStorage.getItem<string>(CHAT_KEY);
  if (saved) {
    const [day, id] = saved.split(" ");
    if (day === today && id) return { chat_id: id };
  }
  return { chat_title: "Raycast" };
}

async function rememberChat(structured: Record<string, unknown> | undefined) {
  const id = structured?.chat_id;
  if (typeof id === "string" && id) {
    await LocalStorage.setItem(CHAT_KEY, `${new Date().toISOString().slice(0, 10)} ${id}`);
  }
}

async function post(token: string, body: { id: string; method: string; params: Record<string, unknown> }) {
  return fetch(MCP_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    },
    body: JSON.stringify({ jsonrpc: "2.0", ...body }),
  });
}

/** One JSON-RPC request, refreshing a token Corsair stopped accepting once before asking to sign in again. */
async function request(body: { id: string; method: string; params: Record<string, unknown> }) {
  let res = await post(await authorize(), body);
  if (res.status === 401) {
    await expireAccessToken();
    res = await post(await authorize(), body);
    if (res.status === 401) throw new SignInRequiredError("Corsair signed you out. Sign in again to continue.");
  }
  if (!res.ok && !(res.headers.get("content-type") ?? "").includes("json")) {
    throw new CorsairError(`Corsair didn't answer (${res.status}). Try again in a moment.`, String(res.status));
  }
  const message = await readReply(res, body.id);
  if (message.error) throw new CorsairError(message.error.message, String(message.error.code));
  return message;
}

let served: Promise<Set<string>> | undefined;

/** The tools this link serves, asked once per command. A link without a Corsair repo has no `memory` or `upload_file`. */
export function servedTools(): Promise<Set<string>> {
  served ??= request({ id: randomUUID(), method: "tools/list", params: {} })
    .then((message) => new Set(((message.result as { tools?: { name: string }[] })?.tools ?? []).map((t) => t.name)))
    .catch((err) => {
      served = undefined;
      throw err;
    });
  return served;
}

/**
 * Fails with NeedsRepoError when the link doesn't serve `name`, before anything is sent. A "no" isn't kept, so
 * Try Again asks the server afresh: the person may have gained a repo since.
 */
export async function requireRepoTool(name: string) {
  if ((await servedTools()).has(name)) return;
  served = undefined;
  throw new NeedsRepoError();
}

/**
 * Calls one Corsair MCP tool and returns its structured reply.
 * `turn` names what the person asked, in a few words, for Corsair's records.
 */
export async function callTool<T>(name: string, args: Record<string, unknown> = {}, turn?: string): Promise<T> {
  const fullArgs = { ...args, ...(await chatArgs()), ...(turn ? { turn } : {}) };
  const message = await request({ id: randomUUID(), method: "tools/call", params: { name, arguments: fullArgs } });
  const result = message.result ?? {};
  const structured = result.structuredContent;
  await rememberChat(structured);
  if (result.isError) {
    const said = typeof structured?.message === "string" ? structured.message : textOf(result.content);
    if (structured?.code === "no_repo" || NO_REPO.test(said)) throw new NeedsRepoError();
    throw new CorsairError(
      said || "Corsair couldn't do that.",
      typeof structured?.code === "string" ? structured.code : undefined,
      typeof structured?.ref === "string" ? structured.ref : undefined,
    );
  }
  if (structured) return structured as T;
  const text = textOf(result.content);
  try {
    return JSON.parse(text) as T;
  } catch {
    return { message: text } as T;
  }
}
