import { Cache, LocalStorage, OAuth, Toast, open, showToast } from "@raycast/api";
import { createHash, randomBytes, randomUUID } from "crypto";
import { createServer } from "http";
import type { AddressInfo } from "net";

// Login com o perfil pelo OAuth do Zerômetro (o mesmo do MCP), pedindo tokens do recurso /api.
// O navegador devolve o código a um servidor local da extensão (RFC 8252); a cada login a
// extensão se registra na instância (registro dinâmico) e guarda o client_id por endereço, para
// renovar os tokens. Os tokens ficam no cofre do Raycast, que já mostra o "Sair" nas preferências.

// Só guarda os tokens (o cofre e o "Sair" do Raycast): o login em si não usa o `authorize` dele.
const oauth = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Zerômetro",
  providerIcon: "extension-icon.png",
  description: "Sign in with your Zerômetro @handle and password.",
});

const CLIENT_NAME = "Zerômetro for Raycast";
const SCOPE = "zerometro";
const clientKey = (server: string) => `oauth-client:${server}`;
/** De qual instância são os tokens guardados: trocar o endereço pede um login novo. */
const TOKENS_SERVER_KEY = "oauth-tokens-server";
/**
 * Muda a cada login novo (não a cada refresh): entra na chave do cache das listas, para os dados
 * de outra conta não aparecerem depois de sair e entrar com outro perfil. Fica no `Cache` (e não
 * no LocalStorage) porque a chave é lida de forma síncrona, na renderização.
 */
const LOGIN_KEY = "oauth-login";
const cache = new Cache();

/** Identifica o último login com o perfil (vazio se ainda não entrou). */
export function currentLogin(): string {
  return cache.get(LOGIN_KEY) ?? "";
}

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
      // Sem rede ou servidor fora do ar (5xx, 429): mantém a sessão e tenta de novo depois. Só
      // uma recusa do servidor (refresh token inválido, cliente desconhecido) pede um login novo.
      if (!(error instanceof TokenError && error.rejected)) throw error;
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
  const verifier = base64url(randomBytes(32));
  const state = base64url(randomBytes(16));
  const callback = await startCallbackServer(state);
  try {
    // Um cliente por login: o endereço de retorno leva a porta, que muda a cada vez.
    const clientId = await registerClient(server, callback.redirectUri);
    const url = new URL(`${server}/authorize`);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: callback.redirectUri,
      scope: SCOPE,
      state,
      code_challenge: base64url(createHash("sha256").update(verifier).digest()),
      code_challenge_method: "S256",
      resource: `${server}/api`,
    }).toString();
    await showToast({ style: Toast.Style.Animated, title: "Sign in to Zerômetro in your browser" });
    await open(url.toString());
    const code = await callback.code;
    const tokens = await tokenRequest(server, {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      client_id: clientId,
      redirect_uri: callback.redirectUri,
      resource: `${server}/api`,
    });
    await LocalStorage.setItem(clientKey(server), clientId);
    const accessToken = await store(server, tokens);
    cache.set(LOGIN_KEY, randomUUID());
    await showToast({ style: Toast.Style.Success, title: "Signed in to Zerômetro" });
    return accessToken;
  } finally {
    callback.close();
  }
}

/** Quanto o login no navegador pode demorar antes de a extensão desistir de esperar. */
const LOGIN_TIMEOUT_MS = 5 * 60_000;

/**
 * Recebe o retorno do login num endereço local (RFC 8252, como os apps nativos): a instância manda
 * o navegador para http://127.0.0.1:<porta>/callback com o código, sem depender do redirect do
 * raycast.com e do deep link de volta para o Raycast.
 */
async function startCallbackServer(state: string) {
  let resolve!: (code: string) => void;
  let reject!: (error: Error) => void;
  const code = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  // Sem isto, um login abandonado (ninguém espera mais o código) viraria um erro não tratado.
  code.catch(() => {});

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname !== "/callback") {
      response.writeHead(404).end();
      return;
    }
    const error = url.searchParams.get("error");
    const received = url.searchParams.get("code");
    const ok = !error && received !== null && url.searchParams.get("state") === state;
    response.writeHead(ok ? 200 : 400, { "content-type": "text/html; charset=utf-8" }).end(callbackPage(ok));
    if (ok) resolve(received);
    else if (error === "access_denied") reject(new Error("Signing in to Zerômetro was cancelled"));
    else
      reject(
        new Error(
          `Signing in to Zerômetro failed: ${url.searchParams.get("error_description") ?? error ?? "invalid response"}`,
        ),
      );
  });
  await new Promise<void>((res, rej) => {
    server.once("error", rej);
    server.listen(0, "127.0.0.1", () => res());
  });
  const { port } = server.address() as AddressInfo;
  const timer = setTimeout(
    () => reject(new Error("Signing in to Zerômetro took too long: try again")),
    LOGIN_TIMEOUT_MS,
  );
  return {
    redirectUri: `http://127.0.0.1:${port}/callback`,
    code,
    close: () => {
      clearTimeout(timer);
      server.close();
    },
  };
}

const callbackPage = (ok: boolean) => `<!doctype html>
<meta charset="utf-8">
<title>Zerômetro</title>
<body style="font-family: system-ui, sans-serif; text-align: center; padding: 4rem 1rem">
<h1>${ok ? "Signed in to Zerômetro" : "Couldn't sign in to Zerômetro"}</h1>
<p>${ok ? "You can close this tab and go back to Raycast." : "Go back to Raycast and try again."}</p>
</body>`;

/** Registra a extensão na instância (registro dinâmico) com o endereço de retorno deste login. */
async function registerClient(server: string, redirectUri: string): Promise<string> {
  const response = await fetch(`${server}/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: CLIENT_NAME,
      redirect_uris: [redirectUri],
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
  return body.client_id;
}

const base64url = (bytes: Buffer) => bytes.toString("base64url");

class TokenError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TokenError";
  }

  /** O servidor recusou as credenciais (400/401 do OAuth), e não uma falha passageira. */
  get rejected() {
    return isRejection(this.status);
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
      response.status,
      body.error ?? "token_error",
      isRejection(response.status)
        ? `Signing in to Zerômetro failed: ${body.error_description ?? response.status}`
        : `Couldn't reach Zerômetro (${response.status}): try again in a moment`,
    );
  }
  return body as TokenResponse;
}

async function store(server: string, tokens: TokenResponse): Promise<string> {
  await oauth.setTokens(tokens);
  await LocalStorage.setItem(TOKENS_SERVER_KEY, server);
  return tokens.access_token;
}

const isRejection = (status: number) => status === 400 || status === 401;
