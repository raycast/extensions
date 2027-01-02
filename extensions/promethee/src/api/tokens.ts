import { PrometheeError, isInvalidGrant, isRedirectRejection } from "./errors";
import { assertOk, request, type FetchLike } from "./http";
import { asRecord } from "./objects";
import { redirectDiagnostic } from "./registration";

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
}

export async function exchangeAuthorizationCode(
  fetchImpl: FetchLike,
  input: {
    tokenEndpoint: string;
    clientId: string;
    code: string;
    codeVerifier: string;
    redirectUri: string;
    resource: string;
  }
): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: input.redirectUri,
    client_id: input.clientId,
    code_verifier: input.codeVerifier,
    resource: input.resource,
  });
  return postToken(fetchImpl, input.tokenEndpoint, body, input.redirectUri);
}

export async function refreshAccessToken(
  fetchImpl: FetchLike,
  input: {
    tokenEndpoint: string;
    clientId: string;
    refreshToken: string;
    resource: string;
  }
): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: input.refreshToken,
    client_id: input.clientId,
    resource: input.resource,
  });
  const tokens = await postToken(fetchImpl, input.tokenEndpoint, body, undefined);
  return { ...tokens, refresh_token: tokens.refresh_token ?? input.refreshToken };
}

async function postToken(
  fetchImpl: FetchLike,
  tokenEndpoint: string,
  body: URLSearchParams,
  redirectUri: string | undefined
): Promise<TokenResponse> {
  const result = await request(fetchImpl, tokenEndpoint, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (result.status < 200 || result.status >= 300) {
    if (redirectUri && isRedirectRejection(result.status, result.text)) {
      throw new PrometheeError("oauth", "Promethee rejected Raycast's redirect URI.", {
        status: result.status,
        detail: redirectDiagnostic({
          redirectUri,
          endpoint: tokenEndpoint,
          status: result.status,
          body: result.text,
        }),
      });
    }
    if (isInvalidGrant(result.text)) {
      throw new PrometheeError("unauthenticated", "Connect Promethee to continue.", {
        status: result.status,
        detail: result.text,
      });
    }
    assertOk(result, "Token request failed.");
  }
  const record = asRecord(result.json);
  const accessToken = record && typeof record.access_token === "string" ? record.access_token : undefined;
  if (!accessToken) {
    throw new PrometheeError("malformed", "Promethee returned a response the extension could not read.", {
      detail: result.text,
    });
  }
  return {
    access_token: accessToken,
    refresh_token: typeof record?.refresh_token === "string" ? record.refresh_token : undefined,
    expires_in: typeof record?.expires_in === "number" ? record.expires_in : undefined,
    scope: typeof record?.scope === "string" ? record.scope : undefined,
    id_token: typeof record?.id_token === "string" ? record.id_token : undefined,
  };
}
