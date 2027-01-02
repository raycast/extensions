import { OAuth } from "@raycast/api";

const clientId = "alf_client_kJfeZPWmctjm6W_9CpqtP-WHCq_U_FI18cCNE6mHGiI";
const issuer = "https://dashboard.applaunchflow.com";
const resource = "https://mcp.applaunchflow.com/mcp";
const scope = "projects:read";
const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "AppLaunchFlow",
  providerIcon: "icon.png",
  description: "Read your projects and keyword rankings.",
});

async function exchange(fields: Record<string, string>) {
  const response = await fetch(issuer + "/api/oauth/token", {
    method: "POST",
    redirect: "error",
    body: new URLSearchParams({ client_id: clientId, resource, ...fields }),
  });
  if (!response.ok) {
    if (
      response.status === 400 &&
      fields.refresh_token &&
      (await response.json()).error === "invalid_grant"
    ) {
      await client.removeTokens();
      return signIn();
    }
    throw new Error("Could not authorize AppLaunchFlow. Please retry.");
  }
  const data = await response.json();
  if (
    !data.access_token ||
    !data.refresh_token ||
    !(data.expires_in > 0) ||
    data.scope !== scope
  )
    throw new Error("Unexpected AppLaunchFlow authorization response.");
  await client.setTokens(data);
  return data.access_token as string;
}

async function signIn(): Promise<string> {
  const request = await client.authorizationRequest({
    endpoint: issuer + "/oauth/authorize",
    clientId,
    scope,
    extraParameters: { resource },
  });
  const { authorizationCode } = await client.authorize(request);
  return exchange({
    grant_type: "authorization_code",
    code: authorizationCode,
    code_verifier: request.codeVerifier,
    redirect_uri: request.redirectURI,
  });
}

async function authorize() {
  const tokens = await client.getTokens();
  if (tokens?.accessToken && !tokens.isExpired()) return tokens.accessToken;
  if (tokens?.refreshToken)
    return exchange({
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
    });
  return signIn();
}

// Parallel list requests must share a single refresh because refresh tokens rotate.
let pending: Promise<string> | undefined;
export function accessToken() {
  return (pending ??= authorize().finally(() => {
    pending = undefined;
  }));
}

export async function forgetRejectedToken(token: string) {
  if ((await client.getTokens())?.accessToken === token)
    await client.removeTokens();
}
