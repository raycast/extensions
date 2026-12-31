export type RuTrackerErrorCode =
  | "CLOUDFLARE_CHALLENGE"
  | "AUTH_REQUIRED"
  | "CSRF_MISSING"
  | "INVALID_COOKIES"
  | "INVALID_REF"
  | "INVALID_PARAM"
  | "INVALID_URL"
  | "PROXY_ERROR"
  | "TIMEOUT"
  | "SIZE_LIMIT"
  | "TOO_MANY_REDIRECTS"
  | "NOT_FOUND"
  | "INVALID_TORRENT"
  | "HTTP_ERROR"
  | "API_ERROR"
  | "NETWORK_ERROR"
  | "FILE_ERROR";

export interface RuTrackerErrorOptions {
  status?: number;
  code?: RuTrackerErrorCode | string;
  hint?: string;
  url?: string;
  /** True ONLY when connection failed before reaching the peer (e.g. ECONNREFUSED/ENOTFOUND). */
  preDelivery?: boolean;
}

export class RuTrackerError extends Error {
  status?: number;
  code?: string;
  hint?: string;
  url?: string;
  preDelivery?: boolean;

  constructor(message: string, opts?: RuTrackerErrorOptions) {
    super(redactSecrets(message));
    this.name = "RuTrackerError";
    this.status = opts?.status;
    this.code = opts?.code;
    this.hint = opts?.hint ? redactSecrets(opts.hint) : undefined;
    this.url = opts?.url ? redactSecrets(opts.url) : undefined;
    this.preDelivery = opts?.preDelivery;
  }
}

/**
 * Scrubs HTTP auth headers, RuTracker session/CSRF cookies, form tokens, proxy credentials,
 * and BitTorrent passkeys from freeform text so secrets never appear in UI messages or toasts.
 */
export function redactSecrets(input: string): string {
  if (!input) return input;
  let out = input;
  // Scrub embedded URL credentials (e.g. http://user:pass@proxy:7890)
  out = out.replace(/(\bhttps?:\/\/)([^/\s@:]+):([^/\s@]+)@/gi, "$1<REDACTED>@");
  // Scrub HTTP Cookie / Set-Cookie / Authorization / Proxy-Authorization headers
  out = out.replace(/((?:set-)?cookie\s*:\s*)[^"\r\n}]+/gi, "$1<REDACTED>");
  out = out.replace(/((?:proxy-)?authorization\s*:\s*(?:bearer|basic)\s+)[^\s\r\n"'\\},]+/gi, "$1<REDACTED>");
  // Scrub RuTracker cookie / CSRF / credential key=value and JSON "key":"value"
  out = out.replace(
    /((?:\\?["'])?(?:bb_session|bb_dl|bb_guid|bb_data|form_token|cf_clearance|session_id|pass_hash|login_password|passkey|auth_key)(?:\\?["'])?\s*[:=]\s*(?:\\?["'])?)([^"'\\\s;&,}\r\n]+)/gi,
    "$1<REDACTED>",
  );
  // Scrub HTML hidden inputs carrying form_token / session / auth_key values
  out = out.replace(
    /(name\s*=\s*["'](?:form_token|bb_session|auth_key)["'][^>]*value\s*=\s*["'])([^"']+)(["'])/gi,
    "$1<REDACTED>$3",
  );
  out = out.replace(
    /(value\s*=\s*["'])([^"']+)(["'][^>]*name\s*=\s*["'](?:form_token|bb_session|auth_key)["'])/gi,
    "$1<REDACTED>$3",
  );
  // Scrub sensitive query parameters (CSRF/session/passkey tokens) without touching short numeric IDs
  out = out.replace(/([?&](?:form_token|bb_session|bb_dl|passkey|sid|pk)=)([a-z0-9._~+/=-]{8,})/gi, "$1<REDACTED>");
  return out;
}

export function createAbortError(signal?: AbortSignal): Error {
  const reason = signal?.reason;
  if (reason instanceof Error && reason.name === "AbortError") {
    return reason;
  }
  const err = new Error(reason instanceof Error ? reason.message : "Request aborted");
  err.name = "AbortError";
  return err;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Wraps a shared/deduplicated promise so each caller can abort independently without
 * aborting or poisoning the shared promise for React StrictMode double-mounts.
 */
export function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return promise;
  }
  if (signal.aborted) {
    return Promise.reject(createAbortError(signal));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError(signal));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

export interface ErrorPresentation {
  title: string;
  message: string;
  needsCookies: boolean;
  needsPreferences: boolean;
}

export function getErrorPresentation(error: unknown): ErrorPresentation {
  if (error instanceof RuTrackerError) {
    switch (error.code) {
      case "CLOUDFLARE_CHALLENGE":
        return {
          title: "Cloudflare Verification Required",
          message:
            error.hint ||
            "Open RuTracker in your browser, complete the verification check manually, then update your cf_clearance cookie and matching Browser User-Agent in Cookie Manager or Extension Preferences.",
          needsCookies: true,
          needsPreferences: true,
        };
      case "AUTH_REQUIRED":
      case "CSRF_MISSING":
        return {
          title: "RuTracker Session Required",
          message:
            error.hint ||
            "Sign in to RuTracker in your browser and paste your session cookies (bb_session / cf_clearance) into Cookie Manager or Extension Preferences.",
          needsCookies: true,
          needsPreferences: true,
        };
      case "INVALID_COOKIES":
        return {
          title: "Invalid Cookie Format",
          message: error.hint ? `${error.message} ${error.hint}` : error.message,
          needsCookies: true,
          needsPreferences: false,
        };
      case "PROXY_ERROR":
      case "INVALID_URL":
        return {
          title: "Proxy or Site Origin Error",
          message: error.hint ? `${error.message} ${error.hint}` : error.message,
          needsCookies: false,
          needsPreferences: true,
        };
      case "TIMEOUT":
      case "NETWORK_ERROR":
        return {
          title: "Connection Failed",
          message: error.hint
            ? `${error.message} ${error.hint}`
            : `${error.message} Check your network, VPN, or HTTP/HTTPS Proxy URL in Extension Preferences.`,
          needsCookies: false,
          needsPreferences: true,
        };
      case "NOT_FOUND":
        return {
          title: "Not Found",
          message: error.hint ? `${error.message} ${error.hint}` : error.message,
          needsCookies: false,
          needsPreferences: false,
        };
      case "INVALID_REF":
      case "INVALID_PARAM":
        return {
          title: "Invalid Input",
          message: error.hint ? `${error.message} ${error.hint}` : error.message,
          needsCookies: false,
          needsPreferences: false,
        };
      default:
        return {
          title: "Request Failed",
          message: error.hint ? `${error.message} ${error.hint}` : error.message,
          needsCookies: error.status === 403,
          needsPreferences: error.status === 403,
        };
    }
  }

  const raw = error instanceof Error ? error.message : String(error);
  return {
    title: "Request Failed",
    message: redactSecrets(raw),
    needsCookies: false,
    needsPreferences: false,
  };
}
