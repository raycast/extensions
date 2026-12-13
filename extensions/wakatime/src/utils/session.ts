import type { OAuthService } from "@raycast/utils";

export class SignInRequired extends Error {}

type Service = Pick<
  OAuthService,
  "authorize" | "clientId" | "refreshTokenUrl" | "tokenUrl" | "tokenRefreshResponseParser"
> & {
  client: Pick<OAuthService["client"], "getTokens" | "setTokens" | "removeTokens">;
};

export function createSession(service: Service, background: boolean) {
  let pending: Promise<string> | undefined;

  async function signIn() {
    if (!background) return service.authorize();

    const tokens = await service.client.getTokens();
    const required = new SignInRequired("Open Show Summary to connect WakaTime.");
    if (!tokens?.accessToken) throw required;
    if (!tokens.isExpired()) return tokens.accessToken;
    if (!tokens.refreshToken) throw required;

    // OAuthService.authorize() can open consent after a failed refresh. Widgets cannot do that on load.
    const response = await fetch(service.refreshTokenUrl ?? service.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: service.clientId,
        grant_type: "refresh_token",
        refresh_token: tokens.refreshToken,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const refreshed = response.ok ? service.tokenRefreshResponseParser(await response.json()) : undefined;

    // Another widget or a foreground sign-in may have replaced the session during the request.
    const current = await service.client.getTokens();
    if (current?.accessToken !== tokens.accessToken || current.refreshToken !== tokens.refreshToken) {
      if (current?.accessToken && !current.isExpired()) return current.accessToken;
      throw required;
    }
    if (response.status === 400 || response.status === 401 || response.status === 403) throw required;
    if (!response.ok) throw new Error("Could not refresh WakaTime. Try again later.");

    if (typeof refreshed?.access_token !== "string" || !refreshed.access_token) throw required;
    await service.client.setTokens({ ...refreshed, refresh_token: refreshed.refresh_token ?? tokens.refreshToken });
    return refreshed.access_token;
  }

  return {
    // Show Summary requests several resources at once. Share a single consent or refresh flow.
    token() {
      pending ??= signIn().finally(() => {
        pending = undefined;
      });
      return pending;
    },
    async invalidate(rejected: string) {
      if ((await service.client.getTokens())?.accessToken === rejected) {
        await service.client.removeTokens();
      }
    },
  };
}
