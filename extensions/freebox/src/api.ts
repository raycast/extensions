import { createHmac } from "node:crypto";

const appId = "com.raycast.freebox";
export type Method = "GET" | "POST" | "PUT" | "DELETE";

export class ConfigurationError extends Error {}
export class TransientError extends Error {}

export function serverOrigin(host = "", allowLocalHttp = false) {
  const input = host.trim() || "mafreebox.freebox.fr";
  const address = input.includes("://") ? input : "http://" + input;
  const invalid = "Dans les préférences, indiquez l’adresse locale de la Freebox ou une URL HTTPS de confiance.";
  if (!URL.canParse(address)) throw new ConfigurationError(invalid);
  const url = new URL(address);
  const localName =
    url.hostname === "mafreebox.freebox.fr" || url.hostname === "localhost" || /^[\w-]+\.local$/.test(url.hostname);
  const privateIPv4 = /^(?:192\.168|10\.\d+|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(url.hostname);
  const localHttp = url.protocol === "http:" && (localName || privateIPv4);
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" && !localHttp)
  ) {
    throw new ConfigurationError(invalid);
  }
  if (localHttp && !allowLocalHttp) {
    throw new ConfigurationError(
      "Indiquez une adresse HTTPS ou cochez « Autoriser le HTTP local » dans les préférences sur un réseau de confiance.",
    );
  }
  return url.origin;
}

class ApiError extends Error {
  code: string;
  constructor(code: string) {
    super(
      code === "insufficient_rights" || code === "denied"
        ? "Vérifiez les autorisations de l’application dans Freebox OS."
        : code === "invalid_token"
          ? "Relancez la commande « Associer la Freebox »."
          : code === "auth_required"
            ? "La session Freebox OS a expiré. Réessayez."
            : "Erreur de Freebox OS (" + code + ")",
    );
    this.code = code;
  }
}

export function createClient(origin: string, readToken: () => Promise<string | undefined>, send = fetch) {
  let base: Promise<string> | undefined;
  let session: Promise<string> | undefined;

  async function fetchJson<T>(url: string, options: RequestInit = {}) {
    try {
      const response = await send(url, { ...options, signal: AbortSignal.timeout(8000), redirect: "error" });
      if (response.status >= 500 || response.status === 408 || response.status === 429)
        throw new TransientError("Freebox OS temporairement indisponible (HTTP " + response.status + ").");
      const data = (await response.json()) as T & { error_code?: string };
      if (!response.ok && !data.error_code) throw new ApiError("HTTP " + response.status);
      return data;
    } catch (error) {
      if (error instanceof ApiError || error instanceof TransientError) throw error;
      throw new TransientError("Impossible de joindre Freebox OS. Vérifiez le réseau et l’adresse de votre Freebox.");
    }
  }

  async function discover() {
    const info = await fetchJson<{ api_version: string; api_base_url: string }>(origin + "/api_version");
    const version = Number.parseInt(info.api_version, 10);
    if (!(version >= 4) || !/^\/[\w/-]+\/$/.test(info.api_base_url))
      throw new Error("Cette version de Freebox OS est incompatible.");
    return origin + info.api_base_url + "v" + version;
  }

  async function call<T>(path: string, method: Method = "GET", body?: unknown, token?: string): Promise<T> {
    base ??= discover().catch((error) => {
      base = undefined;
      throw error;
    });
    const headers: Record<string, string> = {};
    if (token) headers["X-Fbx-App-Auth"] = token;
    if (body !== undefined && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
    const data = await fetchJson<{ success: boolean; result: T }>((await base) + path, {
      method,
      headers,
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
    if (!data.success) throw new ApiError(data.error_code || "échec de la requête");
    return data.result;
  }

  async function login() {
    const token = await readToken();
    if (!token) throw new Error("Lancez « Associer la Freebox » pour autoriser ce Mac.");
    const { challenge } = await call<{ challenge: string }>("/login/");
    const password = createHmac("sha1", token).update(challenge).digest("hex");
    const result = await call<{ session_token: string }>("/login/session/", "POST", { app_id: appId, password });
    if (!result.session_token) throw new ApiError("invalid_token");
    return result.session_token;
  }

  async function request<T>(path: string, method: Method = "GET", body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const current = (session ??= login().catch((error) => {
        session = undefined;
        throw error;
      }));
      const token = await current;
      try {
        return await call<T>(path, method, body, token);
      } catch (error) {
        const expired = error instanceof ApiError && error.code === "auth_required";
        if (session === current && (expired || (error instanceof ApiError && error.code === "invalid_token"))) {
          session = undefined;
        }
        // Only an explicit session rejection guarantees the operation was not executed.
        if (!expired || attempt > 0) throw error;
      }
    }
  }

  return {
    request,
    pair: (device_name: string) =>
      call<{ app_token: string; track_id: number }>("/login/authorize/", "POST", {
        app_id: appId,
        app_name: "Raycast Freebox",
        app_version: "1.0.0",
        device_name,
      }),
    status: (id: number) => call<{ status: string }>("/login/authorize/" + id),
  };
}
