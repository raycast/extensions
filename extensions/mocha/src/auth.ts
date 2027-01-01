import { OAuth } from "@raycast/api";
import { Problem } from "./tasks";

const clientId = "dc791dae-7c0f-4a13-bcf4-6cd9b5d04b81";
const issuer = "https://zkjlzjbqenhzotyezmys.supabase.co/auth/v1/oauth";
const client = new OAuth.PKCEClient({
  providerName: "Mocha",
  providerIcon: "extension-icon.png",
  redirectMethod: OAuth.RedirectMethod.Web,
  description:
    "Sign in to Mocha. Choose task write access to add and complete tasks. No project or tag access is needed.",
});
export async function signOut() {
  await client.removeTokens();
}

async function exchange(params: Record<string, string>) {
  const response = await fetch(issuer + "/token", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    body: new URLSearchParams({ client_id: clientId, ...params }),
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    if (
      error?.error === "invalid_grant" &&
      params.refresh_token &&
      (await client.getTokens())?.refreshToken === params.refresh_token
    )
      await signOut();
    throw new Problem("Couldn’t sign in. Try again or reconnect Mocha.");
  }
  const data = (await response.json()) as OAuth.TokenResponse;
  if (!data.access_token || !data.refresh_token || !data.expires_in)
    throw new Problem("Mocha sign-in did not finish.");
  if (
    params.grant_type === "refresh_token" &&
    (await client.getTokens())?.refreshToken !== params.refresh_token
  )
    throw new Problem("Your Mocha session changed. Try again.");
  await client.setTokens(data);
  return data.access_token;
}
async function authorize() {
  const tokens = await client.getTokens();
  if (tokens && !tokens.isExpired()) return tokens.accessToken;
  if (tokens?.refreshToken)
    return exchange({
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
    });
  const req = await client.authorizationRequest({
    endpoint: issuer + "/authorize",
    clientId,
    scope: "openid",
  });
  if (req.redirectURI !== "https://raycast.com/redirect?packageName=Extension")
    throw new Problem("Unexpected sign-in destination.");
  const { authorizationCode } = await client.authorize(req);
  return exchange({
    grant_type: "authorization_code",
    code: authorizationCode,
    code_verifier: req.codeVerifier,
    redirect_uri: req.redirectURI,
  });
}
let pending: Promise<string> | undefined;
export function access() {
  return (pending ??= authorize().finally(() => {
    pending = undefined;
  }));
}
export async function forgetIfCurrent(token: string) {
  if ((await client.getTokens())?.accessToken === token) await signOut();
}
