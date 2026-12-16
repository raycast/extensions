// Sign-in and tokens. The browser step is Raycast's PKCE client (Authorizer); the token requests are ours: todopia
// takes them form-encoded with the client id, and answers RFC 6749 §5.

import type { Fetch } from "./mcp";
import { REQUEST_TIMEOUT_MS } from "./mcp";

/**
 * Raycast's own Client ID Metadata Document (OAuth.clientIdMetadataDocument in @raycast/api), which identifies the
 * extension to todopia: no registration of ours (ADR 0080). The refresh request names it too.
 */
export const CLIENT_ID = "https://www.raycast.com/.well-known/oauth-client-metadata/raycast.json";

/** tasks:write to add tasks; tasks:read for find_tasks, the duplicate check (every todopia grant has it). */
export const SCOPE = "tasks:read tasks:write";

/** The token set as Raycast keeps it. */
export interface Tokens {
  accessToken: string;
  refreshToken?: string;
  /** Raycast's TokenSet.isExpired(): a little before the access token really expires. */
  expired: boolean;
}

/** An RFC 6749 §5.1 answer, as Raycast's setTokens takes it. */
export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
}

export interface TokenStore {
  get(): Promise<Tokens | undefined>;
  set(r: TokenResponse): Promise<void>;
  remove(): Promise<void>;
}

/** What the browser step gave back: the code and what its exchange must repeat. */
export interface Authorization {
  code: string;
  verifier: string;
  redirectURI: string;
  clientId: string;
}

/** Authorizer runs the browser step: Raycast opens todopia's consent page and waits for its redirect. */
export interface Authorizer {
  authorize(authorizeURL: string, scope: string, resource: string): Promise<Authorization>;
}

/** AuthError is a token request todopia refused: the tokens are no good (disconnected, expired) or never came. */
export class AuthError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "AuthError";
  }
}

export class Auth {
  constructor(
    private readonly doFetch: Fetch,
    private readonly server: string,
    private readonly store: TokenStore,
    private readonly authorizer: Authorizer,
  ) {}

  private get resource(): string {
    return `${this.server}/mcp`;
  }

  /**
   * token returns an access token: the stored one while it lasts, else a refreshed one, else — only when interactive
   * (a run the person started) — a new sign-in in the browser. undefined when a sign-in is needed and the run may not
   * open one. A refused refresh drops the tokens; a failing network throws (the caller keeps its captures).
   */
  async token(interactive: boolean): Promise<string | undefined> {
    const t = await this.store.get();
    if (t && !t.expired) return t.accessToken;
    return this.renew(t, interactive);
  }

  /** afterUnauthorized is token() after /mcp refused the current access token (401): never the same token again. */
  async afterUnauthorized(interactive: boolean): Promise<string | undefined> {
    return this.renew(await this.store.get(), interactive);
  }

  private async renew(t: Tokens | undefined, interactive: boolean): Promise<string | undefined> {
    if (t?.refreshToken) {
      try {
        const r = await this.request({
          grant_type: "refresh_token",
          client_id: CLIENT_ID,
          refresh_token: t.refreshToken,
          resource: this.resource,
        });
        // todopia rotates the refresh token on every use; keep the old one only if an answer ever omits it.
        await this.store.set({ ...r, refresh_token: r.refresh_token ?? t.refreshToken });
        return r.access_token;
      } catch (e) {
        if (!(e instanceof AuthError)) throw e;
        await this.store.remove();
      }
    } else if (t) {
      await this.store.remove();
    }
    if (!interactive) return undefined;
    return this.signIn();
  }

  /** signIn opens todopia's consent page and exchanges the code it sends back. */
  async signIn(): Promise<string> {
    let a: Authorization;
    try {
      a = await this.authorizer.authorize(`${this.server}/oauth/authorize`, SCOPE, this.resource);
    } catch (e) {
      // The person closed the browser step, cancelled on the consent page, or it timed out.
      throw new AuthError("The sign-in did not finish", { cause: e });
    }
    const r = await this.request({
      grant_type: "authorization_code",
      client_id: a.clientId,
      code: a.code,
      code_verifier: a.verifier,
      redirect_uri: a.redirectURI,
      resource: this.resource,
    });
    await this.store.set(r);
    return r.access_token;
  }

  private async request(params: Record<string, string>): Promise<TokenResponse> {
    const res = await this.doFetch(`${this.server}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const body = (await res.json().catch((e: Error) => {
      throw new Error(`todopia's sign-in answer (${res.status}) did not read: ${e.message}`);
    })) as Partial<TokenResponse> & { error?: string; error_description?: string };
    if (res.status === 400 && body.error) throw new AuthError(body.error_description ?? body.error);
    if (!res.ok) throw new Error(`todopia's sign-in answered ${res.status}`);
    if (typeof body.access_token !== "string") throw new Error("todopia's sign-in answer has no access token");
    return body as TokenResponse;
  }
}
