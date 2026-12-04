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

/** The link has no GitHub repo connected, which is where Corsair keeps to-dos and routines. */
export class NeedsRepoError extends CorsairError {
  constructor() {
    super(
      "Corsair keeps your to-dos and routines in your GitHub repo. Connect one on your Corsair Home page, then try again.",
    );
    this.name = "NeedsRepoError";
  }
}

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

async function post(token: string, name: string, args: Record<string, unknown>, id: string) {
  return fetch(MCP_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }),
  });
}

/**
 * Calls one Corsair MCP tool and returns its structured reply.
 * `turn` names what the person asked, in a few words, for Corsair's records.
 */
export async function callTool<T>(name: string, args: Record<string, unknown> = {}, turn?: string): Promise<T> {
  const id = randomUUID();
  const fullArgs = { ...args, ...(await chatArgs()), ...(turn ? { turn } : {}) };
  let res = await post(await authorize(), name, fullArgs, id);
  if (res.status === 401) {
    // An access token Corsair stopped accepting: refresh once, then ask to sign in.
    await expireAccessToken();
    res = await post(await authorize(), name, fullArgs, id);
    if (res.status === 401) throw new SignInRequiredError("Corsair signed you out. Sign in again to continue.");
  }
  if (!res.ok && !(res.headers.get("content-type") ?? "").includes("json")) {
    throw new CorsairError(`Corsair didn't answer (${res.status}). Try again in a moment.`, String(res.status));
  }
  const message = await readReply(res, id);
  if (message.error) throw new CorsairError(message.error.message, String(message.error.code));
  const result = message.result ?? {};
  const structured = result.structuredContent;
  await rememberChat(structured);
  if (result.isError) {
    const said = typeof structured?.message === "string" ? structured.message : textOf(result.content);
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
