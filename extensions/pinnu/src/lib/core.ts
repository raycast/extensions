/**
 * Everything that does not depend on Raycast: signing in (OAuth 2.1 with PKCE and dynamic client
 * registration), the calls to Pinnu and the text handling. Kept in one file without imports so it
 * can be tested with plain Node (test/core.test.mjs).
 */

export const SERVER = "https://oqjtaomuhbgzqmxkyfpn.supabase.co";
/**
 * The publishable identifier of Pinnu's project, sent as the "apikey" header. Not a secret: the web
 * app ships the same value, and it grants nothing without a signed-in user.
 */
const PUBLIC_PROJECT_ID = "sb_publishable_-ykfmtb2aatOENvYURJNTw_OVcunZjr";
export const WEB = "https://pinnu.app";

export type TokenResponse = { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };
export type Tokens = { accessToken: string; refreshToken?: string; isExpired(): boolean };
export type Client = { clientId: string; redirectUri: string };
export type Authorization = { url: unknown; redirectURI: string; codeVerifier: string };

/** What Raycast provides: secure token storage and the browser part of the sign-in. */
export type AuthHost = {
  fetch: typeof fetch;
  getTokens(): Promise<Tokens | undefined>;
  setTokens(tokens: TokenResponse): Promise<void>;
  removeTokens(): Promise<void>;
  getClient(): Promise<Client | undefined>;
  setClient(client: Client | undefined): Promise<void>;
  /** A new authorization request with its own PKCE verifier and state. */
  request(clientId: string): Promise<Authorization>;
  /** Opens Pinnu's approval page and resolves with the code. */
  authorize(request: Authorization): Promise<string>;
};

export class PinnuError extends Error {}

export function createAuth(host: AuthHost) {
  let pending: Promise<string> | null = null;

  async function register(redirectUri: string): Promise<string> {
    const response = await host.fetch(`${SERVER}/auth/v1/oauth/clients/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        // The name shown on the approval page and under Account → Connect AI in Pinnu.
        client_name: "Raycast",
        client_uri: "https://raycast.com",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        // A public client: there is no secret to hide, PKCE protects the code.
        token_endpoint_auth_method: "none",
      }),
    });
    const body = (await response.json().catch(() => null)) as { client_id?: string } | null;
    if (!response.ok || !body?.client_id) {
      throw new PinnuError("Pinnu could not start the sign-in. Try again later.");
    }
    return body.client_id;
  }

  const token = (params: Record<string, string>) =>
    host.fetch(`${SERVER}/auth/v1/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
    });

  async function parse(response: Response, oldRefresh?: string): Promise<TokenResponse> {
    const body = (await response.json().catch(() => null)) as TokenResponse | null;
    if (!response.ok || !body?.access_token) {
      throw new PinnuError("Pinnu did not accept the sign-in. Try again.");
    }
    return { ...body, refresh_token: body.refresh_token ?? oldRefresh };
  }

  async function signIn(): Promise<string> {
    let client = await host.getClient();
    // The redirect address is Raycast's to decide, so ask for it before registering.
    const { redirectURI } = await host.request(client?.clientId ?? "unregistered");
    if (!client || client.redirectUri !== redirectURI) {
      client = { clientId: await register(redirectURI), redirectUri: redirectURI };
      await host.setClient(client);
    }
    const request = await host.request(client.clientId);
    let code: string;
    try {
      code = await host.authorize(request);
    } catch (error) {
      // Register again next time, in case Pinnu no longer knows this client.
      await host.setClient(undefined);
      throw error;
    }
    const tokens = await parse(
      await token({
        grant_type: "authorization_code",
        code,
        client_id: client.clientId,
        redirect_uri: request.redirectURI,
        code_verifier: request.codeVerifier,
      }),
    );
    await host.setTokens(tokens);
    return tokens.access_token;
  }

  async function current(stale: string | undefined): Promise<string> {
    const tokens = await host.getTokens();
    if (!tokens) {
      return signIn();
    }
    if (tokens.accessToken !== stale && !tokens.isExpired()) {
      return tokens.accessToken;
    }
    const client = await host.getClient();
    if (tokens.refreshToken && client) {
      const response = await token({
        grant_type: "refresh_token",
        refresh_token: tokens.refreshToken,
        client_id: client.clientId,
      });
      // Anything else than "no" is a temporary fault: keep the sign-in.
      if (![400, 401, 403, 404].includes(response.status)) {
        const next = await parse(response, tokens.refreshToken);
        await host.setTokens(next);
        return next.access_token;
      }
    }
    await host.removeTokens();
    return signIn();
  }

  return {
    /** A valid access token. Pass the one the server just refused to force a new one. */
    accessToken(stale?: string): Promise<string> {
      // One at a time: a refresh token can only be used once.
      pending ??= current(stale).finally(() => {
        pending = null;
      });
      return pending;
    },
  };
}

export type Note = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  edited_at: string;
  /** "email" or "web" when someone else wrote the content. */
  origin: string | null;
};

const COLUMNS = "id,title,body,pinned,edited_at,origin";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The query for a list of notes. Every search word has to be in the title or the text. */
export function listQuery({ search = "", checklists = false, limit = 50 } = {}): string {
  const params = [`select=${COLUMNS}`, "trashed_at=is.null", "archived=is.false"];
  for (const word of search.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 10)) {
    const pattern = `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    params.push(`search_text=ilike.${encodeURIComponent(pattern)}`);
  }
  if (checklists) {
    // "- [ ]" or "- [x]": the underscore stands for one character.
    params.push(`body=like.${encodeURIComponent("%- [_]%")}`);
  }
  params.push("order=pinned.desc,position.desc,id.asc", `limit=${limit}`);
  return params.join("&");
}

/** One checklist line per non-empty input line. A leading list marker is replaced. */
export function checklistLines(input: string): string {
  return input
    .split(/\r?\n/)
    .map((line) => {
      const match = /^\s*(?:[-*+]\s+)?(?:\[([ xX])\]\s*)?(.*)$/.exec(line);
      const text = match?.[2].trim() ?? "";
      const done = (match?.[1] ?? " ").toLowerCase() === "x";
      return text && !/^[-*+]$/.test(text) ? `- [${done ? "x" : " "}] ${text}` : "";
    })
    .filter(Boolean)
    .join("\n");
}

export function progress(body: string): { done: number; total: number } {
  const marks = [...body.matchAll(/^\s*[-*+]\s+\[([ xX])\]/gm)];
  return { done: marks.filter((m) => m[1] !== " ").length, total: marks.length };
}

export function noteTitle(note: Pick<Note, "title" | "body">): string {
  const first = note.body.split("\n").find((line) => line.trim()) ?? "";
  return note.title.trim() || first.replace(/^\s*(?:#+|[-*+]\s+(?:\[[ xX]\])?)\s*/, "").slice(0, 80) || "Untitled";
}

/**
 * A "](" or "]:" that is not followed by a plainly written http:, https: or mailto:. Those two are
 * the only ways to give a bracket a target (inline link and reference definition).
 */
const OTHER_TARGET = /\](?=[(:])(?![(:][ \t\r\n]*(?:https?|mailto):)/gi;

/**
 * Note text for the detail view. Notes can contain text from other people (email, web, shared
 * notes), so nothing is loaded or run from them: images become links, raw HTML and autolinks stay
 * text, and only web and mail links work (not raycast:// or other app links).
 *
 * The target is not decoded and judged: the scheme has to be written out. Markdown also reads
 * "raycast&#58;//" and "raycast\://" as app links, and an invisible character after "]" stops every
 * such spelling at once.
 */
export function safeMarkdown(body: string): string {
  return body
    .replace(/!+\[/g, "[")
    .replace(/<(?=[a-z/!?])/gi, "&lt;")
    .replace(OTHER_TARGET, "]​");
}

export const noteUrl = (id: string) => `${WEB}/anteckning/${id}`;

const MESSAGES: Record<string, string> = {
  note_not_found: "The note was not found, or you can only read it.",
  note_limit_reached: "Your account has reached its limit of 20,000 notes.",
  connection_revoked: "This connection was removed in Pinnu. Log out in the extension preferences and sign in again.",
  text_empty: "There is nothing to add.",
};

export function createApi(auth: ReturnType<typeof createAuth>, request: typeof fetch) {
  async function call<T>(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const send = (token: string) =>
      request(`${SERVER}/rest/v1/${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          apikey: PUBLIC_PROJECT_ID,
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    let token = await auth.accessToken();
    let response = await send(token);
    if (response.status === 401) {
      token = await auth.accessToken(token);
      response = await send(token);
    }
    const answer = (await response.json().catch(() => null)) as unknown;
    if (!response.ok) {
      const code = (answer as { message?: string } | null)?.message ?? "";
      throw new PinnuError(MESSAGES[code] ?? `Pinnu answered with an error (${response.status}).`);
    }
    return answer as T;
  }

  /** "Last used" under Account → Connect AI. The note is saved even if this fails. */
  const touch = () => call("rpc/touch_ai_client", {}).catch(() => undefined);

  return {
    notes: (options?: { search?: string; checklists?: boolean }) => call<Note[]>(`notes?${listQuery(options)}`),

    async addNote(note: { title: string; content: string; checklist: boolean }): Promise<string> {
      const body = note.checklist ? checklistLines(note.content) : note.content;
      if (!note.title.trim() && !body.trim()) {
        throw new PinnuError("Write a title or some content.");
      }
      const created = await call<{ id: string }[]>(
        "notes?select=id",
        { title: note.title.trim(), body },
        { prefer: "return=representation" },
      );
      await touch();
      return created[0].id;
    },

    async addToChecklist(noteId: string, items: string): Promise<void> {
      const lines = checklistLines(items);
      if (!UUID.test(noteId) || !lines) {
        throw new PinnuError(MESSAGES.text_empty);
      }
      // One step in the database, so nothing written at the same time is overwritten.
      await call("rpc/append_to_note", { p_note_id: noteId, p_text: lines });
      await touch();
    },
  };
}
