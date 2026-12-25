import { SignInError } from "./sign-in-error";
import { setTimeout as delay } from "node:timers/promises";
// OAuth transport/state machine kept independent of Raycast for regression tests.
export interface StoredTokens {
  accessToken?: string;
  refreshToken?: string;
  isExpired(): boolean;
}
export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  scope?: string;
}
export interface OAuthStore {
  getTokens(): Promise<StoredTokens | undefined>;
  setTokens(tokens: TokenResponse): Promise<void>;
  removeTokens(): Promise<void>;
  authorizationRequest(options: { endpoint: string; clientId: string; scope: string }): Promise<{
    codeVerifier: string;
    redirectURI: string;
  }>;
  authorize(request: { codeVerifier: string; redirectURI: string }): Promise<{ authorizationCode: string }>;
}
export class OAuthSession {
  private pending?: Promise<string>;
  private login?: AbortController;
  cancelLogin() {
    this.login?.abort(new Error("Sign-in cancelled"));
  }
  constructor(
    private store: OAuthStore,
    private config: { clientId: string; authorizeUrl: string; tokenUrl: string },
    private request: typeof fetch = fetch,
  ) {}

  authorize(): Promise<string> {
    // One refresh/exchange per process, including concurrent metadata calls.
    if (!this.pending) {
      this.login = new AbortController();
      this.pending = this.resolve(this.login.signal).finally(() => {
        this.login = undefined;
        this.pending = undefined;
      });
    }
    return this.pending;
  }

  async discardRejected(token: string): Promise<boolean> {
    if ((await this.store.getTokens())?.accessToken !== token) return false;
    await this.store.removeTokens();
    return true;
  }

  async signOut(): Promise<void> {
    this.cancelLogin();
    // Do not let a pending exchange restore tokens after logout.
    try {
      await this.pending;
    } catch {
      /* cancellation or failed exchange */
    }
    await this.store.removeTokens();
  }

  private async resolve(signal: AbortSignal): Promise<string> {
    const current = await this.store.getTokens();
    if (current?.accessToken && !current.isExpired()) return current.accessToken;
    let consumed = false;
    if (current?.refreshToken) {
      const result = await this.exchange({ grant_type: "refresh_token", refresh_token: current.refreshToken });
      if (result && result !== "consumed") {
        result.refresh_token ??= current.refreshToken;
        await this.store.setTokens(result);
        return result.access_token;
      }
      // Another command may be rotating the same token in Raycast secure storage.
      // A reuse response alone is never grounds for deleting a shared session.
      consumed = result === "consumed";
      for (const wait of consumed ? [0, 100, 200, 400, 800] : [0]) {
        if (wait) await delay(wait, undefined, { signal });
        signal.throwIfAborted();
        const latest = await this.store.getTokens();
        if (latest?.refreshToken !== current.refreshToken) {
          if (latest?.accessToken && !latest.isExpired()) return latest.accessToken;
          throw new SignInError("Session changed. Please retry.");
        }
      }
      if (!consumed) await this.store.removeTokens();
    } else if (current?.accessToken) {
      await this.store.removeTokens();
    }
    signal.throwIfAborted();
    const authRequest = await this.store.authorizationRequest({
      endpoint: this.config.authorizeUrl,
      clientId: this.config.clientId,
      scope: "openid offline_access",
    });
    signal.throwIfAborted();
    // Raycast owns the browser window. Stop awaiting it on logout and never exchange a late code.
    const cancelled = new Promise<never>((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), { once: true }),
    );
    const { authorizationCode } = await Promise.race([this.store.authorize(authRequest), cancelled]);
    signal.throwIfAborted();
    const result = await this.exchange({
      grant_type: "authorization_code",
      code: authorizationCode,
      code_verifier: authRequest.codeVerifier,
      redirect_uri: authRequest.redirectURI,
    });
    if (!result || result === "consumed")
      throw new SignInError("Sign-in expired or was rejected. Please sign in to ToneClone again.");
    if (consumed && (await this.store.getTokens())?.refreshToken !== current?.refreshToken) {
      throw new SignInError("Session changed during sign-in. Please retry.");
    }
    await this.store.setTokens(result);
    return result.access_token;
  }

  private async exchange(params: Record<string, string>): Promise<TokenResponse | "consumed" | undefined> {
    let response: Response;
    try {
      response = await this.request(this.config.tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: this.config.clientId, ...params }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new SignInError("Unable to reach ToneClone sign-in. Please try again.");
    }
    // Never put authorization codes, tokens, or provider response bodies in errors/logs.
    if (!response.ok) {
      const error = (await response.json().catch(() => ({}))) as { error?: string; error_code?: string };
      if (
        params.grant_type === "refresh_token" &&
        (response.status === 400 || response.status === 401) &&
        error?.error_code === "refresh_token_already_used"
      ) {
        return "consumed";
      }
      const expiredSession = ["refresh_token_not_found", "session_not_found", "session_expired"].includes(
        error?.error_code ?? "",
      );
      if (
        (response.status === 400 || response.status === 401) &&
        (error?.error === "invalid_grant" || (params.grant_type === "refresh_token" && expiredSession))
      )
        return undefined;
      throw new SignInError("ToneClone sign-in is temporarily unavailable. Please try again.");
    }
    const body = (await response.json().catch(() => ({}))) as Partial<TokenResponse>;
    if (
      !body ||
      typeof body !== "object" ||
      typeof body.access_token !== "string" ||
      !body.access_token ||
      !Number.isFinite(body.expires_in) ||
      (body.expires_in ?? 0) <= 0 ||
      typeof body.token_type !== "string" ||
      body.token_type.toLowerCase() !== "bearer" ||
      (body.refresh_token !== undefined && typeof body.refresh_token !== "string")
    ) {
      throw new SignInError("ToneClone returned an invalid sign-in response. Please try again.");
    }
    return body as TokenResponse;
  }
}
