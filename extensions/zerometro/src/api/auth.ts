import { LocalStorage, OAuth } from "@raycast/api";

// Login com o perfil pelo OAuth do Zerômetro (o mesmo do MCP), pedindo tokens do recurso /api.
// O cliente se registra sozinho na instância (registro dinâmico) e guarda o client_id por
// endereço; os tokens ficam no cofre do Raycast, que já mostra o "Sair" nas preferências.

const oauth = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Zerômetro",
  providerIcon: "extension-icon.png",
  description: "Sign in with your Zerômetro @handle and password.",
});

const CLIENT_NAME = "Zerômetro for Raycast";
/** O endereço que o Raycast usa no `RedirectMethod.Web` (o mesmo de todas as extensões). */
const REDIRECT_URI = "https://raycast.com/redirect?packageName=Extension";
const SCOPE = "zerometro";
const clientKey = (server: string) => `oauth-client:${server}`;
/** De qual instância são os tokens guardados: trocar o endereço pede um login novo. */
const TOKENS_SERVER_KEY = "oauth-tokens-server";

export class NotLoggedInError extends Error {
  constructor() {
    super("Sign in to Zerômetro to continue");
    this.name = "NotLoggedInError";
  }
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
}

/**
 * Access token do /api para a instância. Usa o guardado, renova com o refresh token quando
 * vence e, sem nenhum dos dois, abre o login no navegador (se `interactive`; a barra de menus
 * rodando em segundo plano não pode abrir nada e recebe `NotLoggedInError`).
 */
export function accessToken(server: string, { interactive }: { interactive: boolean }) {
  // Um pedido de cada vez: a lista carrega a biblioteca e o timer juntos, e dois logins abririam
  // duas janelas (e o refresh token gira a cada uso, então só um dos dois daria certo).
  pending ??= resolveToken(server, interactive).finally(() => {
    pending = undefined;
  });
  return pending;
}

let pending: Promise<string> | undefined;

async function resolveToken(server: string, interactive: boolean): Promise<string> {
  if ((await LocalStorage.getItem<string>(TOKENS_SERVER_KEY)) !== server) {
    await oauth.removeTokens();
  }
  const saved = await oauth.getTokens();
  if (saved?.accessToken && !saved.isExpired()) return saved.accessToken;
  const clientId = await LocalStorage.getItem<string>(clientKey(server));
  if (saved?.refreshToken && clientId) {
    try {
      const refreshed = await tokenRequest(server, {
        grant_type: "refresh_token",
        refresh_token: saved.refreshToken,
        client_id: clientId,
      });
      return await store(server, refreshed);
    } catch (error) {
      // Sem rede, continua com a sessão; só um "não" do servidor pede um login novo.
      if (!(error instanceof TokenError)) throw error;
    }
  }
  await oauth.removeTokens();
  if (!interactive) throw new NotLoggedInError();
  return login(server);
}

/** Apaga os tokens (o servidor recusou: senha trocada, sessão encerrada, segredo novo). */
export async function forgetTokens() {
  await oauth.removeTokens();
}

async function login(server: string): Promise<string> {
  const clientId = await registeredClient(server);
  const request = await oauth.authorizationRequest({
    endpoint: `${server}/authorize`,
    clientId,
    scope: SCOPE,
    extraParameters: { resource: `${server}/api` },
  });
  const { authorizationCode } = await oauth.authorize(request);
  try {
    const tokens = await tokenRequest(server, {
      grant_type: "authorization_code",
      code: authorizationCode,
      code_verifier: request.codeVerifier,
      client_id: clientId,
      redirect_uri: request.redirectURI,
      resource: `${server}/api`,
    });
    return await store(server, tokens);
  } catch (error) {
    // Cliente que a instância não reconhece mais (a chave dela mudou): registra de novo na próxima.
    if (error instanceof TokenError && error.code === "invalid_client") {
      await LocalStorage.removeItem(clientKey(server));
    }
    throw error;
  }
}

/** O client_id desta instância, registrando a extensão na primeira vez. */
async function registeredClient(server: string): Promise<string> {
  const saved = await LocalStorage.getItem<string>(clientKey(server));
  if (saved) return saved;
  const response = await fetch(`${server}/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: CLIENT_NAME,
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: "none",
    }),
  });
  const body = (await response.json().catch(() => ({}))) as {
    client_id?: string;
    error_description?: string;
  };
  if (!response.ok || !body.client_id) {
    throw new Error(`Zerômetro didn't accept the extension registration: ${body.error_description ?? response.status}`);
  }
  await LocalStorage.setItem(clientKey(server), body.client_id);
  return body.client_id;
}

class TokenError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TokenError";
  }
}

async function tokenRequest(server: string, params: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(`${server}/token`, { method: "POST", body: new URLSearchParams(params) });
  const body = (await response.json().catch(() => ({}))) as Partial<TokenResponse> & {
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !body.access_token) {
    throw new TokenError(
      body.error ?? "token_error",
      `Signing in to Zerômetro failed: ${body.error_description ?? response.status}`,
    );
  }
  return body as TokenResponse;
}

async function store(server: string, tokens: TokenResponse): Promise<string> {
  await oauth.setTokens(tokens);
  await LocalStorage.setItem(TOKENS_SERVER_KEY, server);
  return tokens.access_token;
}
