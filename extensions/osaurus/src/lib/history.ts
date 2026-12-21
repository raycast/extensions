import { HttpError, request } from "./osaurus";

// Osaurus serves its chat history at GET /sessions and GET /sessions/{id}: 1.0 keeps chats in an
// encrypted store, so its database can't be read directly, and Classic (0.25) serves the same API.
// Both are owner-only: free on this Mac, and covered by the access key when Osaurus wants one.

// Owner-only means this Mac, or an access key with full access. A key made for one agent gets 403.
async function ownerRequest(path: string): Promise<Response> {
  try {
    return await request(path, { signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    if (error instanceof HttpError && error.status === 403)
      throw new HttpError(403, "Chat history needs an access key with full access, not one made for a single agent.");
    throw error;
  }
}

export interface Session {
  id: string;
  title: string;
  // ISO 8601
  created_at: string;
  updated_at: string;
  selected_model: string | null;
  source: string;
  pinned: boolean;
}

export async function searchSessions(text: string): Promise<Session[]> {
  // q matches the title or any message, as the History search in Osaurus does. Archived chats are
  // left out unless asked for, as there. Osaurus applies the limit to its newest chats before we
  // sort, so pinned chats are asked for on their own: an old pinned chat would otherwise drop out.
  const params = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ limit: "200", ...extra });
    if (text.trim()) p.set("q", text.trim());
    return p;
  };
  const [recent, pinned] = await Promise.all([
    ownerRequest(`/sessions?${params({})}`).then(sessionsOf),
    ownerRequest(`/sessions?${params({ pinned: "true" })}`).then(sessionsOf),
  ]);
  const byId = new Map([...pinned, ...recent].map((s) => [s.id, s]));
  return [...byId.values()].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.updated_at) - Date.parse(a.updated_at),
  );
}

const sessionsOf = async (res: Response) => ((await res.json()) as { sessions: Session[] }).sessions;

export interface Turn {
  role: string;
  content: string | null;
}

export async function getTurns(sessionId: string): Promise<Turn[]> {
  const res = await ownerRequest(`/sessions/${encodeURIComponent(sessionId)}`);
  return ((await res.json()) as { turns?: Turn[] }).turns ?? [];
}

// The same Markdown as Osaurus's own Export Conversation (ChatSessionExporter.markdown), for the
// text only: the attachments, tool calls, and capabilities lines it adds are left out.
export function exportMarkdown(s: Session, turns: Turn[]): string {
  // Apple's medium date + short time: "Sep 26, 2026 at 10:42 PM".
  // "at" is English; Apple localizes it, add Intl parts if non-English exports matter.
  const date = (t: string) => {
    const d = new Date(t);
    return `${d.toLocaleDateString(undefined, { dateStyle: "medium" })} at ${d.toLocaleTimeString(undefined, { timeStyle: "short" })}`;
  };
  const meta = [
    `Created: ${date(s.created_at)}`,
    `Updated: ${date(s.updated_at)}`,
    ...(s.selected_model ? [`Model: ${s.selected_model}`] : []),
    `Source: ${s.source}`,
  ];
  const role = (r: string) => r[0].toUpperCase() + r.slice(1);
  return (
    [
      `# ${s.title}`,
      `> ${meta.join(" · ")}`,
      ...turns.flatMap((t, i) => [
        `## ${role(t.role)} — turn ${i + 1}`,
        ...(t.content?.trim() ? [t.content.trim()] : []),
      ]),
    ].join("\n\n") + "\n"
  );
}

// "2026-09-26 do you prefer super artificial intelligence": the chat's start date sorts the files,
// then the title's first words, with anything a filesystem or shell treats specially dropped.
export function exportName(s: Session): string {
  const d = new Date(s.created_at);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const words = s.title
    .replace(/[^\p{L}\p{N} _'-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Past 50 characters, stop at the last whole word.
  const short = words.length > 50 ? words.slice(0, 51).replace(/\s*\S*$/, "") || words.slice(0, 50) : words;
  return `${day} ${short || "chat"}`;
}
