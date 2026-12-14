import { getPreferenceValues } from "@raycast/api";
import { accessToken, forgetTokens, NotLoggedInError } from "./auth";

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

/**
 * As preferências do package.json. O Raycast gera um tipo `Preferences` igual no
 * raycast-env.d.ts, mas o arquivo é gerado e fica fora do git: com ele aqui, o `tsc` roda em
 * qualquer lugar (no CI, inclusive).
 */
interface ExtensionPreferences {
  serverUrl: string;
  /** Opcional: o ZEROMETRO_TOKEN (entra como o admin, sem o login do OAuth). */
  token?: string;
}

/** Endereço da instância, sem a barra do fim. */
export function serverUrl(): string {
  return getPreferenceValues<ExtensionPreferences>().serverUrl.trim().replace(/\/+$/, "");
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
  const adminToken = getPreferenceValues<ExtensionPreferences>().token?.trim();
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
