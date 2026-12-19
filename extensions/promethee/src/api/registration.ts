import { RAYCAST_PATH_REDIRECT, RAYCAST_WEB_REDIRECT } from "./config";
import { PrometheeError, isRedirectRejection, truncate } from "./errors";
import { assertOk, request, type FetchLike } from "./http";
import { asRecord } from "./objects";

export interface RegisteredClient {
  clientId: string;
  redirectUris: string[];
}

export function redirectUrisForRegistration(actualRedirectUri: string): string[] {
  return [...new Set([actualRedirectUri, RAYCAST_WEB_REDIRECT, RAYCAST_PATH_REDIRECT])];
}

export function redirectDiagnostic(input: {
  redirectUri: string;
  endpoint: string;
  status?: number;
  body?: string;
}): string {
  const lines = [
    "Promethee rejected Raycast's redirect URI.",
    "",
    `Redirect URI: ${input.redirectUri}`,
    `Endpoint: ${input.endpoint}`,
  ];
  if (input.status) lines.push(`HTTP status: ${input.status}`);
  if (input.body) lines.push(`Response: ${truncate(input.body, 500)}`);
  lines.push(
    "",
    "Allow this exact URI on the Promethee OAuth client. Dynamic registration sends it automatically. If Promethee only accepts a pre-registered public client, set that OAuth Client ID in extension preferences. It is not a secret. Raycast keeps tokens in its secure OAuth storage."
  );
  return lines.join("\n");
}

export async function registerPublicClient(
  fetchImpl: FetchLike,
  registrationEndpoint: string,
  redirectUri: string
): Promise<RegisteredClient> {
  const redirectUris = redirectUrisForRegistration(redirectUri);
  const result = await request(fetchImpl, registrationEndpoint, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Promethee for Raycast",
      redirect_uris: redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      application_type: "native",
    }),
  });

  if (result.status < 200 || result.status >= 300) {
    if (isRedirectRejection(result.status, result.text)) {
      throw new PrometheeError("oauth", "Promethee rejected Raycast's redirect URI.", {
        status: result.status,
        detail: redirectDiagnostic({
          redirectUri,
          endpoint: registrationEndpoint,
          status: result.status,
          body: result.text,
        }),
      });
    }
    assertOk(result, "Dynamic client registration failed.");
  }

  const record = asRecord(result.json);
  const clientId = record && typeof record.client_id === "string" ? record.client_id : undefined;
  if (!clientId) {
    throw new PrometheeError("oauth", "Promethee did not return an OAuth client ID.", { detail: result.text });
  }
  const authMethod =
    record && typeof record.token_endpoint_auth_method === "string" ? record.token_endpoint_auth_method : "none";
  if (authMethod !== "none") {
    throw new PrometheeError(
      "oauth",
      "Promethee registered a confidential OAuth client. Raycast can only use a public PKCE client.",
      { detail: "No client secret was stored." }
    );
  }
  if ("client_secret" in (record ?? {}) && record?.client_secret) {
    throw new PrometheeError("oauth", "Promethee returned a client secret. Raycast will not store it.", {
      detail: "Register a public client with token_endpoint_auth_method none.",
    });
  }
  const returned = Array.isArray(record?.redirect_uris)
    ? record.redirect_uris.filter((item): item is string => typeof item === "string")
    : redirectUris;
  if (returned.length && !returned.includes(redirectUri)) {
    throw new PrometheeError("oauth", "Promethee rejected Raycast's redirect URI.", {
      detail: redirectDiagnostic({
        redirectUri,
        endpoint: registrationEndpoint,
        status: result.status,
        body: result.text,
      }),
    });
  }
  return { clientId, redirectUris: returned };
}
