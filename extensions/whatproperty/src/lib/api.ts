import { signedInToken, SignedOutError } from "./auth";

/** What Property's site, where both of its MCP servers live. */
export const ORIGIN = "https://www.whatproperty.co.uk";

/** The open server: calculators, checked deals, the Market Atlas and lookups, with no sign-in. */
const OPEN_MCP = `${ORIGIN}/mcp/calculators`;
/** The member's own server: checks saved to their account, signed in with OAuth. */
export const MEMBER_MCP = `${ORIGIN}/mcp`;

const USER_AGENT = "WhatPropertyRaycast/1.0";

export type Json = Record<string, unknown>;

export type ToolResult = {
  content?: { type: string; text?: string }[];
  structuredContent?: Json;
  isError?: boolean;
};

/** A tool's refusal, in its own words, and whether a plan would lift it. */
export class ToolError extends Error {
  constructor(
    message: string,
    readonly planRequired = false,
    readonly upgradeUrl: string | null = null,
  ) {
    super(message);
    this.name = "ToolError";
  }
}

function rpcBody(name: string, args: Json): string {
  return JSON.stringify({
    jsonrpc: "2.0",
    id: Date.now(),
    method: "tools/call",
    params: { name, arguments: args },
  });
}

async function readReply(res: Response): Promise<ToolResult> {
  const body = (await res.json().catch(() => null)) as Json | null;
  if (!res.ok || !body) {
    const error = body?.error;
    const message = typeof error === "string" ? error : (error as { message?: string } | undefined)?.message;
    throw new Error(message ?? `What Property did not answer (${res.status}). Try again.`);
  }
  if (!body.result) {
    throw new Error((body.error as { message?: string } | undefined)?.message ?? "What Property could not do that.");
  }
  return body.result as ToolResult;
}

/** The text a reply carries for an assistant, which a refusal uses for its reason. */
export function replyText(result: ToolResult): string {
  return (result.content ?? []).find((c) => c.type === "text")?.text ?? "";
}

/**
 * The reply's data, or its refusal thrown as a ToolError. A reply that stops for the member's facts
 * (run_check's needs_details, say) is marked as an error but carries a status: its data is
 * returned for the command to ask for them.
 */
function structured(result: ToolResult): Json {
  const sc = result.structuredContent ?? {};
  if (result.isError) {
    if (typeof sc.status === "string" && sc.planRequired !== true) return sc;
    const upgradeUrl = typeof sc.upgradeUrl === "string" ? sc.upgradeUrl : null;
    const said = typeof sc.message === "string" ? sc.message : replyText(result);
    const text = said.replace(/\s*Start it at https?:\/\/\S+$/, "");
    throw new ToolError(text || "What Property could not do that.", sc.planRequired === true, upgradeUrl);
  }
  return sc;
}

/** A free tool on the open server: no account needed. */
export async function callOpenTool<T = Json>(name: string, args: Json = {}): Promise<T> {
  const res = await fetch(OPEN_MCP, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "user-agent": USER_AGENT,
    },
    body: rpcBody(name, args),
  });
  return structured(await readReply(res)) as T;
}

/**
 * A tool on the member's server, with their token: refreshed and sent once more if it has lapsed.
 * Throws SignedOutError when they are not signed in.
 */
export async function callMemberTool<T = Json>(name: string, args: Json = {}): Promise<T> {
  for (const retry of [false, true]) {
    const token = await signedInToken(retry);
    const res = await fetch(MEMBER_MCP, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${token}`,
        "user-agent": USER_AGENT,
      },
      body: rpcBody(name, args),
    });
    if (res.status === 401) continue;
    return structured(await readReply(res)) as T;
  }
  throw new SignedOutError();
}
