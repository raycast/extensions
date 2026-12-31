import { getPreferenceValues } from "@raycast/api";
import { createHash } from "crypto";
import { accessToken, currentLogin, forgetTokens, NotLoggedInError } from "./auth";

/** Erro devolvido pela API (`{ error: { code, message } }`) ou pela rede. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Endereço da instância, sem a barra do fim. */
export function serverUrl(): string {
  return getPreferenceValues<Preferences>().serverUrl.trim().replace(/\/+$/, "");
}

/**
 * De qual instância e conta são os dados: entra nos argumentos dos `useCachedPromise`, para o
 * cache de um servidor (ou de outra conta) não aparecer depois de trocar as preferências ou o
 * login, e as ações não mexerem num `gameId` que lá é outro jogo. O token do admin entra só como
 * hash, para não ir parar no cache em texto puro.
 */
export function accountScope(): string {
  const adminToken = getPreferenceValues<Preferences>().token?.trim();
  const account = adminToken
    ? `admin:${createHash("sha256").update(adminToken).digest("hex").slice(0, 16)}`
    : `user:${currentLogin()}`;
  return `${serverUrl()}|${account}`;
}

export interface ApiOptions {
  method?: string;
  body?: unknown;
  /**
   * Pode abrir o login no navegador se ainda não entrou (padrão: sim). A barra de menus, que
   * roda em segundo plano, passa `false` e recebe `NotLoggedInError`.
   */
  interactive?: boolean;
}

/** Chama `/api{path}` com o token do admin (se configurado) ou o do login, e devolve o JSON. */
export async function api<T>(path: string, { method, body, interactive = true }: ApiOptions = {}): Promise<T> {
  const server = serverUrl();
  const adminToken = getPreferenceValues<Preferences>().token?.trim();
  const bearer = adminToken || (await accessToken(server, { interactive }));
  let response: Response;
  try {
    response = await fetch(`${server}/api${path}`, {
      method: method ?? "GET",
      headers: {
        authorization: `Bearer ${bearer}`,
        // A extensão é só em inglês (a Raycast Store não aceita outros idiomas): os erros também.
        "accept-language": "en",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (cause) {
    throw new ApiError(0, "network_error", `Couldn't reach Zerômetro (${(cause as Error).message})`);
  }

  const text = await response.text();
  const data: unknown = text ? safeJson(text) : undefined;
  if (!response.ok) {
    if (response.status === 401) {
      if (adminToken) {
        throw new ApiError(401, "unauthorized", "Token rejected: check the extension preferences");
      }
      // Senha trocada ou sessão encerrada: o próximo comando pede o login de novo.
      await forgetTokens();
      throw new NotLoggedInError();
    }
    const error = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new ApiError(
      response.status,
      error?.code ?? "http_error",
      error?.message ?? `Zerômetro answered ${response.status}`,
    );
  }
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
