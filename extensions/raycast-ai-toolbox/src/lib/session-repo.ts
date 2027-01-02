// Multi-session repository. Pure logic over a KV backend, with injectable
// clock / id generator for deterministic tests. Persists ONLY conversation
// content (never the API key or other secrets) and enforces count/size caps.

import { Session, SessionSummary, Turn } from "../types";
import type { KV } from "./kv";

export const INDEX_KEY = "raycast-ai-toolbox.sessions.index.v2";
export const ACTIVE_KEY = "raycast-ai-toolbox.sessions.active.v2";
export const SESSION_PREFIX = "raycast-ai-toolbox.session.v2.";
export const MAX_SESSIONS = 50;
export const MAX_TURNS_PER_SESSION = 100;

export function sessionKey(id: string): string {
  return `${SESSION_PREFIX}${id}`;
}

/** Auto-generate a session title from the first user query. */
export function deriveTitle(query: string): string {
  const firstLine = (query.trim().split(/\r?\n/)[0] ?? "").trim();
  if (!firstLine) return "新对话";
  return firstLine.length > 40
    ? `${firstLine.slice(0, 40).trimEnd()}…`
    : firstLine;
}

export function summarize(session: Session): SessionSummary {
  return {
    id: session.id,
    title: session.title,
    updatedAt: session.updatedAt,
    turnCount: session.turns.length,
    model: session.model,
  };
}

function toTurn(raw: Record<string, unknown>): Turn {
  const status = raw.status === "streaming" ? "stopped" : raw.status;
  return {
    id: typeof raw.id === "number" ? raw.id : 0,
    query: typeof raw.query === "string" ? raw.query : "",
    answer: typeof raw.answer === "string" ? raw.answer : "",
    reasoning: typeof raw.reasoning === "string" ? raw.reasoning : "",
    model: typeof raw.model === "string" ? raw.model : "",
    status:
      status === "complete" || status === "stopped" || status === "error"
        ? status
        : "complete",
    error: typeof raw.error === "string" ? raw.error : undefined,
  };
}

function normalizeSession(
  input: Record<string, unknown>,
  fallbackId: string,
): Session {
  const rawTurns = Array.isArray(input.turns) ? input.turns : [];
  const turns = rawTurns
    .filter(
      (t): t is Record<string, unknown> => typeof t === "object" && t !== null,
    )
    .map(toTurn)
    .slice(-MAX_TURNS_PER_SESSION);
  return {
    id: typeof input.id === "string" ? input.id : fallbackId,
    title:
      typeof input.title === "string" && input.title ? input.title : "新对话",
    createdAt: typeof input.createdAt === "number" ? input.createdAt : 0,
    updatedAt: typeof input.updatedAt === "number" ? input.updatedAt : 0,
    model: typeof input.model === "string" ? input.model : "",
    turns,
  };
}

function isSummary(x: unknown): x is SessionSummary {
  return (
    typeof x === "object" &&
    x !== null &&
    typeof (x as Record<string, unknown>).id === "string" &&
    typeof (x as Record<string, unknown>).updatedAt === "number"
  );
}

export interface RepoDeps {
  now?: () => number;
  newId?: () => string;
  maxSessions?: number;
  maxTurns?: number;
}

export interface SessionRepo {
  listSummaries(): Promise<SessionSummary[]>;
  getSession(id: string): Promise<Session | null>;
  saveSession(session: Session): Promise<void>;
  deleteSession(id: string): Promise<{ nextActiveId: string | null }>;
  getActiveId(): Promise<string | null>;
  setActiveId(id: string | null): Promise<void>;
  createSession(model?: string): Promise<Session>;
  ensureActive(model?: string): Promise<Session>;
}

export function createSessionRepo(kv: KV, deps: RepoDeps = {}): SessionRepo {
  const now = deps.now ?? ((): number => Date.now());
  const newId =
    deps.newId ??
    ((): string =>
      globalThis.crypto?.randomUUID?.() ??
      `s_${Date.now()}_${Math.random().toString(36).slice(2)}`);
  const maxSessions = deps.maxSessions ?? MAX_SESSIONS;
  const maxTurns = deps.maxTurns ?? MAX_TURNS_PER_SESSION;

  async function readIndex(): Promise<SessionSummary[]> {
    const raw = await kv.get(INDEX_KEY);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isSummary) : [];
    } catch {
      return [];
    }
  }

  async function writeIndex(list: SessionSummary[]): Promise<void> {
    await kv.set(INDEX_KEY, JSON.stringify(list));
  }

  async function getActiveId(): Promise<string | null> {
    return (await kv.get(ACTIVE_KEY)) || null;
  }

  async function setActiveId(id: string | null): Promise<void> {
    if (id) await kv.set(ACTIVE_KEY, id);
    else await kv.delete(ACTIVE_KEY);
  }

  async function getSession(id: string): Promise<Session | null> {
    const raw = await kv.get(sessionKey(id));
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null) return null;
      return normalizeSession(parsed as Record<string, unknown>, id);
    } catch {
      return null;
    }
  }

  async function saveSession(session: Session): Promise<void> {
    const turns = session.turns
      .slice(-maxTurns)
      .map((t) =>
        t.status === "streaming" ? { ...t, status: "stopped" as const } : t,
      );
    const stored: Session = { ...session, turns, updatedAt: now() };
    await kv.set(sessionKey(stored.id), JSON.stringify(stored));

    const index = await readIndex();
    const next = [
      summarize(stored),
      ...index.filter((s) => s.id !== stored.id),
    ];
    const dedup = new Map<string, SessionSummary>();
    for (const s of next) dedup.set(s.id, s);
    const sorted = [...dedup.values()].sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );
    const kept = sorted.slice(0, maxSessions);
    const dropped = sorted.slice(maxSessions);
    await writeIndex(kept);
    for (const d of dropped) await kv.delete(sessionKey(d.id));
  }

  async function deleteSession(
    id: string,
  ): Promise<{ nextActiveId: string | null }> {
    await kv.delete(sessionKey(id));
    const index = await readIndex();
    const kept = index.filter((s) => s.id !== id);
    await writeIndex(kept);
    const active = await getActiveId();
    const nextActiveId = active === id ? (kept[0]?.id ?? null) : active;
    await setActiveId(nextActiveId);
    return { nextActiveId };
  }

  async function createSession(model = ""): Promise<Session> {
    const t = now();
    const session: Session = {
      id: newId(),
      title: "新对话",
      createdAt: t,
      updatedAt: t,
      model,
      turns: [],
    };
    await saveSession(session);
    await setActiveId(session.id);
    return session;
  }

  async function ensureActive(model = ""): Promise<Session> {
    const active = await getActiveId();
    if (active) {
      const existing = await getSession(active);
      if (existing) return existing;
    }
    const index = await readIndex();
    if (index.length > 0) {
      const mostRecent = await getSession(index[0].id);
      if (mostRecent) {
        await setActiveId(mostRecent.id);
        return mostRecent;
      }
    }
    return createSession(model);
  }

  return {
    listSummaries,
    getSession,
    saveSession,
    deleteSession,
    getActiveId,
    setActiveId,
    createSession,
    ensureActive,
  };

  async function listSummaries(): Promise<SessionSummary[]> {
    return readIndex();
  }
}
