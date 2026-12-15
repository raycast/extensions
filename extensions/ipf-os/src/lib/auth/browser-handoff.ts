import { OAuth } from "@raycast/api";

import { ApiError } from "../api/errors";
import { getApiBaseUrl, getWebAppUrl } from "../config";
import { refreshMealsStatus } from "../meals/status";
import type { AuthProvider, AuthSession } from "./provider";
import { withSessionLock } from "./session-lock";
import { postForTokens } from "./token-client";
import {
  advanceSessionRevision,
  clearSession,
  expireAccessToken,
  getSessionRevision,
  isAccessTokenExpired,
  isRefreshTokenExpired,
  readSession,
  writeSession,
} from "./token-store";

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "iPF OS",
  providerIcon: "extension-icon.png",
  description: "Connect your iPF OS account",
});

const FALLBACK_ADMIN_EMAIL = "admin@ipfsoftwares.com";

export class BrowserHandoffAuthProvider implements AuthProvider {
  private inFlight?: Promise<AuthSession>;

  async getAccessToken(interactive = true): Promise<string> {
    const session = interactive ? await this.getSession() : await this.getCachedSession();
    if (!session) throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Authentication required");
    return session.accessToken;
  }

  async invalidateAccessToken(accessToken: string): Promise<void> {
    await withSessionLock(() => expireAccessToken(accessToken));
  }

  async signOut(): Promise<void> {
    await withSessionLock(async () => {
      await advanceSessionRevision();
      await Promise.all([clearSession(), client.removeTokens()]);
    });
    await refreshMealsStatus();
  }

  async getCachedSession(options?: { throwOnRefreshError?: boolean }): Promise<AuthSession | undefined> {
    const existing = await readSession();
    if (!existing) return;
    if (isStaff(existing) && !isAccessTokenExpired(existing) && (await client.getTokens())?.accessToken)
      return existing;

    try {
      return await withSessionLock(() => this.refreshSession());
    } catch (error) {
      if (options?.throwOnRefreshError && !(error instanceof ApiError && error.isAuthFailure)) throw error;
    }
  }

  async getSession(): Promise<AuthSession> {
    if (!this.inFlight) {
      this.inFlight = this.establishSession().finally(() => {
        this.inFlight = undefined;
      });
    }

    return this.inFlight;
  }

  private async refreshSession(): Promise<AuthSession | undefined> {
    const existing = await readSession();
    if (!existing) return;
    if (!(await client.getTokens())?.accessToken || !isStaff(existing)) {
      if (!isStaff(existing)) await client.removeTokens();
      await clearSession();
      return;
    }
    if (!isAccessTokenExpired(existing)) return existing;
    if (isRefreshTokenExpired(existing)) return;

    const renewed = await postForTokens("/auth/refresh", { refreshToken: existing.refreshToken });
    // Raycast can remove its login outside our lock. Only explicit login writes to its OAuth store.
    if (!(await client.getTokens())?.accessToken || !isStaff(renewed)) {
      if (!isStaff(renewed)) await client.removeTokens();
      await clearSession();
      return;
    }
    await writeSession(renewed);
    return renewed;
  }

  private async establishSession(): Promise<AuthSession> {
    const revision = await getSessionRevision();
    const existing = await this.getCachedSession({ throwOnRefreshError: true });
    if (existing) return existing;
    const session = await this.connect();
    if (!isStaff(session)) throw new Error("Connect with your iPF OS staff account.");
    return withSessionLock(async () => {
      if ((await getSessionRevision()) !== revision) {
        throw new Error("The iPF OS session ended during sign-in. Please connect again.");
      }
      await writeSession(session);
      const expiresIn = Math.max(1, Math.floor((Date.parse(session.accessTokenExpiresAt) - Date.now()) / 1000));
      await client.setTokens({ accessToken: session.accessToken, refreshToken: session.refreshToken, expiresIn });
      return session;
    });
  }

  private async connect(): Promise<AuthSession> {
    const request = await client.authorizationRequest({
      endpoint: `${getWebAppUrl()}/connect/raycast`,
      clientId: "ipf-os-raycast",
      scope: "tickets",
      extraParameters: { api_origin: new URL(getApiBaseUrl()).origin },
    });
    const { authorizationCode } = await client.authorize(request);
    return postForTokens("/auth/device/token", {
      code: authorizationCode,
      codeVerifier: request.codeVerifier,
      redirectUri: request.redirectURI,
    });
  }
}

const isStaff = (session: AuthSession) => session.email.toLowerCase() !== FALLBACK_ADMIN_EMAIL;
