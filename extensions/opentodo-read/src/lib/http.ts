export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type Query = Record<string, string | number | boolean | undefined>;

export interface RequestOptions {
  method?: Method;
  query?: Query;
  /** Sent as JSON, unless `contentType` is given: then it goes as it is. */
  body?: unknown;
  contentType?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface RawResponse {
  status: number;
  contentType: string;
  bytes: Buffer;
}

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

/** This computer or the local network: loopback, private and link-local addresses, and `.local` names. */
function isLocal(host: string): boolean {
  if (/^(localhost|.+\.localhost|.+\.local)$/.test(host)) return true;
  // The URL parser has already turned every spelling of an IPv4 address into four numbers.
  if (/^(127|10)(\.\d+){3}$|^(192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))(\.\d+){2}$/.test(host)) return true;
  return /^\[(::1|f[cd][0-9a-f]{2}:.*|fe[89ab][0-9a-f]:.*)\]$/.test(host);
}

/** Accepts the address with or without a trailing slash or `/api/v1`. */
export function normalizeBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ApiError(0, "invalid_config", `Invalid server URL: "${raw}". Example: https://read.example.com`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ApiError(0, "invalid_config", "The server URL must start with https:// or http://");
  }
  if (url.protocol === "http:" && !isLocal(url.hostname)) {
    throw new ApiError(
      0,
      "invalid_config",
      "The server URL must start with https://. Over http:// the API token could be read on the way, so it works only for local addresses.",
    );
  }
  if (url.username || url.password) {
    throw new ApiError(0, "invalid_config", "The server URL must not contain a user name or password");
  }
  return (url.origin + url.pathname).replace(/\/+$/, "").replace(/\/api\/v1$/, "");
}

function describe(status: number, code: string, message: string): string {
  if (status === 401) return "The server refused the API token. Check it in the extension preferences.";
  if (code === "insufficient_scope") return "The API token may not do this. Create a token with more rights.";
  return message || `The server answered HTTP ${status}`;
}

export class ApiClient {
  readonly baseUrl: string;
  private readonly token: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: { baseUrl: string; token: string; fetchImpl?: typeof fetch }) {
    this.baseUrl = normalizeBaseUrl(config.baseUrl);
    this.token = config.token.trim();
    // Said here, since the error of fetch for such a header repeats the token.
    if (!/^[\x21-\x7e]+$/.test(this.token)) {
      throw new ApiError(
        0,
        "invalid_config",
        "The API token is empty or has a space, a line break, or another wrong character.",
      );
    }
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  async raw(path: string, options: RequestOptions = {}): Promise<RawResponse> {
    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
    }
    const headers: Record<string, string> = { Accept: "application/json, */*;q=0.5", ...options.headers };
    headers.Authorization = `Bearer ${this.token}`;
    let body: string | Uint8Array<ArrayBuffer> | undefined;
    if (options.body !== undefined) {
      headers["Content-Type"] = options.contentType ?? "application/json";
      body = options.contentType ? (options.body as string | Uint8Array<ArrayBuffer>) : JSON.stringify(options.body);
    }
    const response = await this.fetchImpl(url.toString(), {
      method: options.method ?? "GET",
      headers,
      body,
      // A followed redirect could carry the token to another host.
      redirect: "manual",
      signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
    });
    if (response.status >= 300 && response.status < 400) {
      throw new ApiError(response.status, "redirect", "The server redirects. Enter its final URL in the preferences.");
    }
    const contentType = response.headers.get("content-type") ?? "";
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!response.ok) {
      let code = `http_${response.status}`;
      let message = "";
      try {
        const error = JSON.parse(bytes.toString("utf8")).error;
        code = error?.code ?? code;
        message = error?.message ?? "";
      } catch {
        // Not a JSON error: the status says enough.
      }
      throw new ApiError(response.status, code, describe(response.status, code, message));
    }
    return { status: response.status, contentType, bytes };
  }

  async json<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const response = await this.raw(path, options);
    if (response.bytes.length === 0) return undefined as T;
    try {
      return JSON.parse(response.bytes.toString("utf8")) as T;
    } catch {
      throw new ApiError(response.status, "not_json", "The server did not answer with JSON. Check the server URL.");
    }
  }

  /** Repeats a request while the server answers `202 {"waiting": true}`: the AI is still at work. */
  async whenReady<T>(path: string, options: RequestOptions, limitMs = 180_000, pauseMs = 2_000): Promise<T> {
    const end = Date.now() + limitMs;
    for (;;) {
      const answer = await this.json<T & { waiting?: boolean }>(path, { timeoutMs: 120_000, ...options });
      if (answer?.waiting !== true) return answer;
      if (Date.now() + pauseMs > end) throw new ApiError(202, "waiting", "The AI is still working. Try again later.");
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
    }
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "TimeoutError") return "The server did not answer in time";
    if (error.message === "fetch failed") return "Cannot reach the server. Check the server URL and your network.";
    return error.message;
  }
  return String(error);
}
