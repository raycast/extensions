// The link between Raycast and the Bevia app on this computer: finding the app, connecting once with a one-time code,
// and sending each call with this extension's own key. The key is kept in Raycast's own encrypted storage for this
// extension, never in a file or a setting.

import { LocalStorage } from "@raycast/api";
import { findRunningBevia, trusted } from "./discover";
import { call } from "./http";
import { mcpCall } from "./replies";

export type Link =
  | { state: "closed" } // Bevia isn't answering on this computer
  | { state: "unpaired"; port: number } // Bevia is open; Raycast has no key for it
  | { state: "linked"; port: number; token: string };
export type Linked = Extract<Link, { state: "linked" }>;

export const GET_BEVIA = "https://bevia.co";
export const CLIENT_NAME = "Raycast";
export const CODE_PLACE =
  "Settings → Share your World → Your AI apps → Somewhere else → Another app: pair it with a one-time code";
export const KEYS_PLACE = "Settings → Share your World → Keys";
export const CLOSED_LINE = "Open Bevia, then try again.";
export const NOT_CONNECTED_LINE = "Raycast isn't connected to Bevia yet.";

export class BeviaError extends Error {
  constructor(
    message: string,
    /** What stands in the way, when it is the link itself. */
    readonly link?: "closed" | "unpaired",
  ) {
    super(message);
  }
}

const STORE = "bevia.connections";
/** Where a key Bevia handed over itself is kept: it works in whichever World is open, so it has no port of its own. */
const APP_KEY = "app";
let rpcId = 1;

async function saved(): Promise<Record<string, string>> {
  try {
    const j = JSON.parse((await LocalStorage.getItem<string>(STORE)) ?? "{}") as Record<string, string>;
    return j && typeof j === "object" ? j : {};
  } catch {
    return {};
  }
}
async function save(slot: number | typeof APP_KEY, token: string): Promise<void> {
  const all = await saved();
  all[String(slot)] = token;
  await LocalStorage.setItem(STORE, JSON.stringify(all));
}
/** Forget a key, wherever it is kept. */
async function drop(token: string): Promise<void> {
  const all = await saved();
  for (const [slot, t] of Object.entries(all)) if (t === token) delete all[slot];
  await LocalStorage.setItem(STORE, JSON.stringify(all));
}

/** Does Bevia still know this key? Only a 401 or 403 from Bevia itself means no: a key is forgotten only then. A
 *  server error, a timeout, or a port the computer can't confirm is Bevia's is "unreachable", and the key is kept. */
async function keyState(port: number, token: string): Promise<"linked" | "rejected" | "unreachable"> {
  if (!(await trusted(port))) return "unreachable";
  try {
    const res = await call(port, "GET", "/whoami", undefined, token, 5000);
    if (res.status >= 200 && res.status < 300) return "linked";
    return res.status === 401 || res.status === 403 ? "rejected" : "unreachable";
  } catch {
    return "unreachable";
  }
}

/** Where things stand right now. Each World has its own port and its own key. */
export async function resolveLink(): Promise<Link> {
  const ports = await findRunningBevia();
  if (ports.length === 0) return { state: "closed" };
  const keys = await saved();
  let unreachable = false;
  for (const port of ports) {
    // The key Bevia handed over works in every World; a key made with a code belongs to one World's port.
    for (const token of [keys[APP_KEY], keys[String(port)]]) {
      if (!token) continue;
      const state = await keyState(port, token);
      if (state === "linked") return { state: "linked", port, token };
      if (state === "rejected" && token !== keys[APP_KEY]) await drop(token);
      if (state === "unreachable") unreachable = true;
    }
  }
  // A saved key Bevia couldn't check just now is kept, and the person is asked to try again rather than connect again.
  if (unreachable) return { state: "closed" };
  return { state: "unpaired", port: ports[0] };
}

/** Finish a connection the Bevia app started (its Connect button opens Raycast with a one-time value): exchange the
 *  value for this extension's key. Only a Bevia that is running on this computer is ever asked. */
export async function connectWithHandoff(port: number, code: string): Promise<Link> {
  const ports = await findRunningBevia();
  if (ports.length === 0) throw new BeviaError(CLOSED_LINE, "closed");
  const expired = "That connection didn't finish in time. In Bevia, press Connect next to Raycast again.";
  if (!ports.includes(port)) throw new BeviaError(expired);
  let res;
  try {
    res = await call(port, "POST", "/pair/app", { code }, undefined, 10_000);
  } catch {
    throw new BeviaError(CLOSED_LINE, "closed");
  }
  const j = res.json as { token?: unknown } | null;
  if (res.status === 404) throw new BeviaError("This Bevia app is older than this extension. Update Bevia.");
  if (res.status < 200 || res.status >= 300 || typeof j?.token !== "string" || !j.token) throw new BeviaError(expired);
  await save(APP_KEY, j.token);
  return { state: "linked", port, token: j.token };
}

const CODE_ERRORS: Record<string, string> = {
  code_mismatch: "That code doesn't match. Check it, or press Show a code again for a fresh one.",
  code_expired: "That code has expired. Press Show a code again in Bevia for a fresh one.",
  no_active_code: "Bevia isn't waiting for a code right now. Press Show a code in Bevia first.",
  reserved_kind: "That code is from another card in Bevia. Use the one under Somewhere else.",
};

/** Connect with the one-time code the Bevia app shows. */
export async function connectWithCode(code: string): Promise<Link> {
  const ports = await findRunningBevia();
  if (ports.length === 0) throw new BeviaError(CLOSED_LINE, "closed");
  let last = "";
  for (const port of ports) {
    let res;
    try {
      res = await call(port, "POST", "/pair", { code: code.trim(), name: CLIENT_NAME, kind: "mcp" }, undefined, 10_000);
    } catch {
      continue;
    }
    const j = res.json as { token?: unknown; error?: unknown } | null;
    if (res.status >= 200 && res.status < 300 && typeof j?.token === "string" && j.token) {
      await save(port, j.token);
      return { state: "linked", port, token: j.token };
    }
    last = typeof j?.error === "string" ? j.error : "";
    if (last === "code_mismatch" || last === "code_expired") break;
  }
  throw new BeviaError(CODE_ERRORS[last] ?? "Bevia didn't accept that code.");
}

/** Forget this extension's key for the World it is linked to. The key itself is turned off in the Bevia app. */
export async function forget(link: Linked): Promise<void> {
  await drop(link.token);
}

/** One call to Bevia. Throws a BeviaError with a line to show when it can't be sent. */
export async function tool(link: Linked, name: string, args: Record<string, unknown>): Promise<unknown> {
  // The key goes only to a port the computer confirms is Bevia's, checked again on every call.
  if (!(await trusted(link.port))) throw new BeviaError(CLOSED_LINE, "closed");
  let res;
  try {
    res = await call(link.port, "POST", "/mcp", mcpCall(rpcId++, name, args), link.token);
  } catch {
    throw new BeviaError(CLOSED_LINE, "closed");
  }
  if (res.status === 401 || res.status === 403) {
    const state = await keyState(link.port, link.token);
    if (state === "linked") {
      throw new BeviaError(`Bevia knows Raycast, but doesn't let it do that. You can change that in ${KEYS_PLACE}.`);
    }
    if (state === "unreachable") throw new BeviaError("Bevia couldn't answer that just now. Try again in a moment.");
    await drop(link.token);
    throw new BeviaError(`${NOT_CONNECTED_LINE} Its key ended or was turned off.`, "unpaired");
  }
  if (res.status >= 400) throw new BeviaError("Bevia couldn't answer that just now. Try again in a moment.");
  return res.json;
}
