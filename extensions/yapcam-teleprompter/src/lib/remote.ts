import { LocalStorage } from "@raycast/api";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const TOKEN_RE = /^[A-Za-z0-9_-]{8,64}$/;
const DEFAULT_ORIGIN = "https://yapcam.cc";
const MAX_PRESSES = 8;
const roomQueues = new Map<string, Promise<unknown>>();

function serializeRoom<T>(roomId: string, fn: () => Promise<T>): Promise<T> {
  const prev = roomQueues.get(roomId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  roomQueues.set(roomId, next);
  next.finally(() => {
    if (roomQueues.get(roomId) === next) roomQueues.delete(roomId);
  });
  return next;
}

export type RemoteAction =
  | "open"
  | "play"
  | "pause"
  | "faster"
  | "slower"
  | "back"
  | "on"
  | "top"
  | "larger"
  | "smaller"
  | "mirror"
  | "record"
  | "unrecord";

export interface RemoteScreen {
  open: boolean;
  going: boolean;
  voice: boolean;
  wpm: number;
  mirror: boolean;
  place: number;
  now: string;
  words: number;
  recording?: boolean;
  phone: string;
  done: number;
}

export interface ParsedRemoteLink {
  origin: string;
  id: string;
  key: string;
}

function fromBase64Url(text: string): Buffer {
  return Buffer.from(text, "base64url");
}

function randomToken(bytes = 8): string {
  return randomBytes(bytes).toString("base64url");
}

export function parseRemoteLink(input: string): ParsedRemoteLink | null {
  const trimmed = String(input || "").trim();
  if (!trimmed) return null;
  let origin = DEFAULT_ORIGIN;
  let fragment = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      return null;
    }
    origin = url.origin;
    fragment = url.hash.replace(/^#/, "");
  } else {
    fragment = trimmed.replace(/^#/, "");
  }
  const [id, key] = fragment.split(".");
  if (!id || !key || !TOKEN_RE.test(id) || !TOKEN_RE.test(key)) return null;
  if (fromBase64Url(key).length !== 16) return null;
  return { origin, id, key };
}

function seal(rawKey: Buffer, value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-128-gcm", rawKey, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, encrypted, tag]).toString("base64url");
}

function unseal(rawKey: Buffer, doc: string): unknown {
  try {
    const all = fromBase64Url(doc);
    if (all.length < 28) return null;
    const iv = all.subarray(0, 12);
    const tag = all.subarray(all.length - 16);
    const ciphertext = all.subarray(12, all.length - 16);
    const decipher = createDecipheriv("aes-128-gcm", rawKey, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    return JSON.parse(plain);
  } catch {
    return null;
  }
}

interface StoredRemoteSession {
  clientId: string;
  session: string;
  version: number;
  lastSeq: number;
}

async function loadSession(roomId: string): Promise<StoredRemoteSession> {
  const raw = await LocalStorage.getItem<string>(`yapcam-remote:${roomId}`);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<StoredRemoteSession>;
      if (
        parsed.clientId &&
        parsed.session &&
        typeof parsed.version === "number" &&
        typeof parsed.lastSeq === "number"
      ) {
        return {
          clientId: parsed.clientId,
          session: parsed.session,
          version: parsed.version,
          lastSeq: parsed.lastSeq,
        };
      }
    } catch {
      // Reset malformed session state.
    }
  }
  const fresh: StoredRemoteSession = {
    clientId: randomToken(6),
    session: randomToken(6),
    version: 0,
    lastSeq: 0,
  };
  await saveSession(roomId, fresh);
  return fresh;
}

async function saveSession(roomId: string, state: StoredRemoteSession): Promise<void> {
  await LocalStorage.setItem(`yapcam-remote:${roomId}`, JSON.stringify(state));
}

function isScreen(value: unknown): value is RemoteScreen {
  if (!value || typeof value !== "object") return false;
  const s = value as Record<string, unknown>;
  return typeof s.open === "boolean" && typeof s.going === "boolean" && typeof s.wpm === "number";
}

async function exchange(
  parsed: ParsedRemoteLink,
  rawKey: Buffer,
  state: StoredRemoteSession,
  presses: { n: number; act: RemoteAction }[],
  afterRev: number,
  sendDoc: boolean,
): Promise<{ rev: number; screen: RemoteScreen | null }> {
  const doc = sendDoc
    ? seal(rawKey, {
        s: state.session,
        v: ++state.version,
        b: { id: state.clientId, presses: presses.slice(-MAX_PRESSES) },
      })
    : undefined;

  const response = await fetch(`${parsed.origin}/api/voice-link`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "YapCam-Raycast/1.0.0",
    },
    body: JSON.stringify({
      id: parsed.id,
      side: "mic",
      after: afterRev,
      ...(doc ? { doc } : {}),
    }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`YapCam remote relay returned HTTP ${response.status}.`);
  }
  const got = (await response.json()) as { doc?: string; rev?: number };
  const rev = typeof got.rev === "number" ? got.rev : afterRev;
  if (!got.doc) return { rev, screen: null };
  const env = unseal(rawKey, got.doc) as { b?: unknown } | null;
  return { rev, screen: env && isScreen(env.b) ? env.b : null };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Reads the current live screen state from a paired YapCam OBS dock or web teleprompter. */
export async function fetchRemoteScreen(remoteUrl: string): Promise<RemoteScreen | null> {
  const parsed = parseRemoteLink(remoteUrl);
  if (!parsed) {
    throw new Error("Invalid YapCam Remote link. Copy it from Remote in yapcam.cc/dock or yapcam.cc/teleprompter.");
  }
  return serializeRoom(parsed.id, async () => {
    const rawKey = fromBase64Url(parsed.key);
    const state = await loadSession(parsed.id);

    let rev = 0;
    let screen: RemoteScreen | null = null;
    const deadline = Date.now() + 3_000;
    let first = true;
    while (Date.now() < deadline) {
      const res = await exchange(parsed, rawKey, state, [], rev, first);
      first = false;
      rev = res.rev;
      if (res.screen) {
        screen = res.screen;
        if (screen.phone === state.clientId) break;
      }
      await sleep(300);
    }
    await saveSession(parsed.id, state);
    return screen;
  });
}

/** Sends one encrypted command to YapCam and waits briefly for confirmation from the dock/browser. */
export async function sendRemoteAction(remoteUrl: string, action: RemoteAction): Promise<RemoteScreen> {
  const parsed = parseRemoteLink(remoteUrl);
  if (!parsed) {
    throw new Error("Invalid YapCam Remote link. Copy it from Remote in yapcam.cc/dock or yapcam.cc/teleprompter.");
  }
  return serializeRoom(parsed.id, async () => {
    const rawKey = fromBase64Url(parsed.key);
    const state = await loadSession(parsed.id);

    // Step 1: Ensure the dock recognizes this Raycast client ID before dispatching the press.
    let rev = 0;
    let screen: RemoteScreen | null = null;
    const handshakeDeadline = Date.now() + 2_500;
    let sentHello = false;
    while (Date.now() < handshakeDeadline) {
      const res = await exchange(parsed, rawKey, state, [], rev, !sentHello);
      sentHello = true;
      rev = res.rev;
      if (res.screen) {
        screen = res.screen;
        if (screen.phone === state.clientId) {
          if (screen.done > state.lastSeq) state.lastSeq = screen.done;
          break;
        }
      }
      await sleep(250);
    }

    // Step 2: Send the command with the next sequence number.
    const nextSeq = ++state.lastSeq;
    const presses = [{ n: nextSeq, act: action }];
    const sent = await exchange(parsed, rawKey, state, presses, rev, true);
    rev = sent.rev;
    if (sent.screen) screen = sent.screen;

    // Step 3: Poll briefly for updated live screen state confirming the command took effect.
    let acknowledged = false;
    const ackDeadline = Date.now() + 2_500;
    while (Date.now() < ackDeadline) {
      if (screen && screen.phone === state.clientId && screen.done >= nextSeq) {
        acknowledged = true;
        break;
      }
      await sleep(250);
      const poll = await exchange(parsed, rawKey, state, presses, rev, false);
      rev = poll.rev;
      if (poll.screen) screen = poll.screen;
    }

    await saveSession(parsed.id, state);
    if (!acknowledged || !screen) {
      throw new Error("YapCam did not respond. Keep yapcam.cc/dock or yapcam.cc/teleprompter open with Remote active.");
    }
    return screen;
  });
}
