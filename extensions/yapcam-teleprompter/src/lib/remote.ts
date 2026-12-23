import { LocalStorage } from "@raycast/api";
import { webcrypto } from "node:crypto";

const subtle = globalThis.crypto?.subtle ?? webcrypto.subtle;
const getRandomValues = (arr: Uint8Array) => (globalThis.crypto ?? webcrypto).getRandomValues(arr);

const TOKEN_RE = /^[A-Za-z0-9_-]{8,64}$/;
const DEFAULT_ORIGIN = "https://yapcam.cc";
const MAX_PRESSES = 8;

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

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function fromBase64Url(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, "base64url"));
}

function randomToken(bytes = 8): string {
  const buf = new Uint8Array(bytes);
  getRandomValues(buf);
  return toBase64Url(buf);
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

async function importAesKey(keyBase64Url: string): Promise<CryptoKey> {
  return subtle.importKey("raw", fromBase64Url(keyBase64Url) as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function seal(key: CryptoKey, value: unknown): Promise<string> {
  const iv = new Uint8Array(12);
  getRandomValues(iv);
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const enc = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  const combined = new Uint8Array(iv.length + enc.length);
  combined.set(iv, 0);
  combined.set(enc, iv.length);
  return toBase64Url(combined);
}

async function unseal(key: CryptoKey, doc: string): Promise<unknown> {
  try {
    const all = fromBase64Url(doc);
    if (all.length < 28) return null;
    const plain = await subtle.decrypt({ name: "AES-GCM", iv: all.subarray(0, 12) }, key, all.subarray(12));
    return JSON.parse(new TextDecoder().decode(plain));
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
  aesKey: CryptoKey,
  state: StoredRemoteSession,
  presses: { n: number; act: RemoteAction }[],
  afterRev: number,
  sendDoc: boolean,
): Promise<{ rev: number; screen: RemoteScreen | null }> {
  const doc = sendDoc
    ? await seal(aesKey, {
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
  const env = (await unseal(aesKey, got.doc)) as { b?: unknown } | null;
  return { rev, screen: env && isScreen(env.b) ? env.b : null };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Reads the current live screen state from a paired YapCam OBS dock or web teleprompter. */
export async function fetchRemoteScreen(remoteUrl: string): Promise<RemoteScreen | null> {
  const parsed = parseRemoteLink(remoteUrl);
  if (!parsed)
    throw new Error("Invalid YapCam Remote link. Copy it from Remote in yapcam.cc/dock or yapcam.cc/teleprompter.");
  const aesKey = await importAesKey(parsed.key);
  const state = await loadSession(parsed.id);

  let rev = 0;
  let screen: RemoteScreen | null = null;
  const deadline = Date.now() + 3_000;
  let first = true;
  while (Date.now() < deadline) {
    const res = await exchange(parsed, aesKey, state, [], rev, first);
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
}

/** Sends one encrypted command to YapCam and waits briefly for confirmation from the dock/browser. */
export async function sendRemoteAction(remoteUrl: string, action: RemoteAction): Promise<RemoteScreen | null> {
  const parsed = parseRemoteLink(remoteUrl);
  if (!parsed)
    throw new Error("Invalid YapCam Remote link. Copy it from Remote in yapcam.cc/dock or yapcam.cc/teleprompter.");
  const aesKey = await importAesKey(parsed.key);
  const state = await loadSession(parsed.id);

  // Step 1: Ensure the dock recognizes this Raycast client ID before dispatching the press.
  let rev = 0;
  let screen: RemoteScreen | null = null;
  const handshakeDeadline = Date.now() + 2_500;
  let sentHello = false;
  while (Date.now() < handshakeDeadline) {
    const res = await exchange(parsed, aesKey, state, [], rev, !sentHello);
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
  const sent = await exchange(parsed, aesKey, state, presses, rev, true);
  rev = sent.rev;
  if (sent.screen) screen = sent.screen;

  // Step 3: Poll briefly for updated live screen state showing the command took effect.
  const ackDeadline = Date.now() + 2_500;
  while (Date.now() < ackDeadline) {
    if (screen && screen.phone === state.clientId && screen.done >= nextSeq) break;
    await sleep(250);
    const poll = await exchange(parsed, aesKey, state, presses, rev, false);
    rev = poll.rev;
    if (poll.screen) screen = poll.screen;
  }

  await saveSession(parsed.id, state);
  return screen;
}
