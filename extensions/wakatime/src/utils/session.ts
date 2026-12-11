import type { OAuthService } from "@raycast/utils";

export class SignInRequired extends Error {}

type Service = {
  authorize: OAuthService["authorize"];
  client: Pick<OAuthService["client"], "getTokens" | "removeTokens">;
};

export function createSession(service: Service, background: boolean) {
  let pending: Promise<string> | undefined;

  async function signIn() {
    if (background) {
      const tokens = await service.client.getTokens();
      if (!tokens?.accessToken || tokens.isExpired()) {
        throw new SignInRequired("Open Show Summary to connect WakaTime.");
      }
      return tokens.accessToken;
    }
    return service.authorize();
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
