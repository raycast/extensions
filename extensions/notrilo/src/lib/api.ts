/**
 * The Notrilo public API (v1), as the four commands use it. Plain functions over `fetch` so the
 * same code runs inside Raycast and in the tests against a real server.
 */

export interface Settings {
  apiKey: string;
  apiBase?: string;
}

export const DEFAULT_API_BASE = "https://api.notrilo.com";

export class NotriloError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const FRIENDLY: Record<string, string> = {
  invalid_api_key: "Notrilo does not accept this API key. Check it in the extension preferences.",
  insufficient_scope: "This API key may not do that. Create a key with every permission in Notrilo under Settings.",
  rate_limited: "Notrilo asks you to slow down. Try again in a minute.",
  plan_required: "This needs a higher Notrilo plan.",
  not_found: "Notrilo could not find that.",
  note_not_ready: "The notes for this meeting are not ready yet.",
  connection_needs_reauth: "Reconnect that tool in Notrilo first.",
  send_required: "This reaches other people, so it needs Send.",
};

export function apiBase(settings: Settings): string {
  const base = (settings.apiBase ?? "").trim() || DEFAULT_API_BASE;
  return base.replace(/\/+$/, "");
}

async function call<T>(
  settings: Settings,
  path: string,
  init: {
    method?: string;
    body?: unknown;
    query?: Record<string, string | number | undefined>;
    signal?: AbortSignal;
  } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const url = new URL(`${apiBase(settings)}/public/v1${path}`);
  for (const [k, v] of Object.entries(init.query ?? {}))
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  const headers: Record<string, string> = {
    Authorization: `Bearer ${settings.apiKey.trim()}`,
    Accept: "application/json",
    "User-Agent": "Notrilo-Raycast/1.0",
  };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetchImpl(url, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  if (!res.ok) {
    let code = "api_error";
    try {
      const j = (await res.json()) as { error?: string };
      if (j.error) code = String(j.error);
    } catch {
      /* no JSON body */
    }
    throw new NotriloError(FRIENDLY[code] ?? `Notrilo answered ${res.status} (${code}).`, code, res.status);
  }
  return (await res.json()) as T;
}

/* Ask ------------------------------------------------------------------------------------------ */

export interface Citation {
  meetingId: string | null;
  recordingId: string;
  segmentId: string;
  startMs: number;
  endMs: number;
  quote?: string;
}
export interface Answer {
  answer: string;
  noAnswer: boolean;
  citations: Citation[];
  sources?: { kind: string; title: string; meetingId: string | null; quote?: string }[];
}

export const askNotri = (s: Settings, question: string, signal?: AbortSignal, f?: typeof fetch) =>
  call<Answer>(s, "/ask", { method: "POST", body: { question: question.trim() }, signal }, f);

/* Search --------------------------------------------------------------------------------------- */

export interface SearchHit {
  id: string;
  kind: string;
  meetingId: string | null;
  title?: string | null;
  snippet?: string | null;
  occurredAt?: string | null;
}

export async function searchNotes(
  s: Settings,
  q: string,
  signal?: AbortSignal,
  f?: typeof fetch,
): Promise<SearchHit[]> {
  const out = await call<{ items: SearchHit[] }>(s, "/search", { query: { q: q.trim(), limit: 20 }, signal }, f);
  return out.items ?? [];
}

/* Agreed work (D-147) -------------------------------------------------------------------------- */

export interface Meeting {
  id: string;
  title: string;
  createdAt: string;
  url: string;
}

export interface WorkField {
  key: string;
  label: string;
  value: string;
}
export interface WorkItem {
  id: string;
  noteId: string;
  kind: string;
  title: string;
  state: string;
  audience: "internal" | "outgoing";
  tool: { name: string; target: { label: string } | null } | null;
  preview: { fields: WorkField[]; recipients: string[] };
  reason: string | null;
  resultUrl: string | null;
  sendAt: string | null;
}
export interface WorkList {
  noteId: string;
  items: WorkItem[];
  finding: boolean;
}

export const recentMeetings = async (s: Settings, limit = 8, signal?: AbortSignal, f?: typeof fetch) =>
  (await call<{ items: Meeting[] }>(s, "/meetings", { query: { limit }, signal }, f)).items ?? [];

export const workOf = (s: Settings, meetingId: string, signal?: AbortSignal, f?: typeof fetch) =>
  call<WorkList>(s, `/meetings/${encodeURIComponent(meetingId)}/work`, { signal }, f);

/** Waits for a person's yes: Approve for work inside Notrilo or a tool, Send for work that reaches other people. */
export const approveItem = (s: Settings, item: Pick<WorkItem, "id" | "audience" | "state">, f?: typeof fetch) =>
  call<WorkList>(s, `/work/${encodeURIComponent(item.id)}/${verbFor(item)}`, { method: "POST" }, f);

export const approveAll = (s: Settings, meetingId: string, f?: typeof fetch) =>
  call<WorkList>(s, `/meetings/${encodeURIComponent(meetingId)}/work/approve-all`, { method: "POST" }, f);

export const verbFor = (item: Pick<WorkItem, "audience" | "state">): "approve" | "send" =>
  item.audience === "outgoing" || item.state === "scheduled" ? "send" : "approve";

/** Items that wait for a decision (proposed, or outgoing inside its send delay). */
export const isWaiting = (item: Pick<WorkItem, "state">) => item.state === "proposed" || item.state === "scheduled";

/** The recent meetings that have work waiting, newest first. */
export async function waitingWork(s: Settings, signal?: AbortSignal, f?: typeof fetch) {
  const meetings = await recentMeetings(s, 8, signal, f);
  const lists = await Promise.all(
    meetings.map(async (m) => {
      try {
        const w = await workOf(s, m.id, signal, f);
        return { meeting: m, items: w.items.filter(isWaiting) };
      } catch (e) {
        if (e instanceof NotriloError && ["note_not_ready", "not_found"].includes(e.code))
          return { meeting: m, items: [] };
        throw e;
      }
    }),
  );
  return lists.filter((l) => l.items.length > 0);
}
