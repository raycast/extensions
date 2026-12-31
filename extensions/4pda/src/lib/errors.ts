export type FourPdaErrorCode =
  | "AUTH_REQUIRED"
  | "CLOUDFLARE_CHALLENGE"
  | "CSRF_MISSING"
  | "FORBIDDEN"
  | "HTTP_ERROR"
  | "INVALID_COOKIES"
  | "INVALID_PARAM"
  | "INVALID_REF"
  | "INVALID_URL"
  | "NETWORK_ERROR"
  | "NOT_FOUND"
  | "PARSE_ERROR"
  | "PROXY_ERROR"
  | "SIZE_LIMIT"
  | "TIMEOUT"
  | "TOO_MANY_REDIRECTS";

export class FourPdaError extends Error {
  status?: number;
  code?: FourPdaErrorCode | string;
  url?: string;
  preDelivery?: boolean;

  constructor(
    message: string,
    opts?: { status?: number; code?: FourPdaErrorCode | string; url?: string; preDelivery?: boolean },
  ) {
    super(redactSecrets(message));
    this.name = "FourPdaError";
    this.status = opts?.status;
    this.code = opts?.code;
    this.url = opts?.url ? redactSecrets(opts.url) : undefined;
    this.preDelivery = opts?.preDelivery;
  }
}

export function redactSecrets(input: string): string {
  let out = input;
  // Scrub HTTP Cookie / Set-Cookie / Authorization / Proxy-Authorization headers
  out = out.replace(/((?:set-)?cookie\s*:\s*)[^"\r\n}]+/gi, "$1<REDACTED>");
  out = out.replace(/((?:proxy-)?authorization\s*:\s*(?:(?:bearer|basic)\s+)?)[^\s\r\n"'\\},]+/gi, "$1<REDACTED>");
  // Scrub embedded credentials in URLs (e.g. proxy URLs with username:password@host)
  out = out.replace(/([a-zA-Z][a-zA-Z\d+\-.]*:\/\/[^/\s:@?#]*:)([^/\s?#]+)@/g, "$1<REDACTED>@");
  // Scrub 4PDA auth cookie / CSRF token key=value, JSON "key":"value", and JSON-escaped \"key\":\"value\"
  out = out.replace(
    /((?:\\?["'])?(?:pass_hash|session_id|cf_clearance|auth_key|ipb_md5_check|md5check|member_id)(?:\\?["'])?\s*[:=]\s*(?:\\?["'])?)([^"'\\\s;&,}\r\n]+)/gi,
    "$1<REDACTED>",
  );
  // Scrub logout / CSRF query token k=<hex>
  out = out.replace(/([?&]k=)([a-f0-9]{16,64})/gi, "$1<REDACTED>");
  return out;
}

export function createAbortError(signal?: AbortSignal): Error {
  const reason = signal?.reason;
  if (reason instanceof Error && reason.name === "AbortError") {
    return reason;
  }
  const err = new Error("The operation was aborted.");
  err.name = "AbortError";
  return err;
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as { name?: string; code?: string };
  return err.name === "AbortError" || err.code === "ABORT_ERR";
}

/**
 * Wraps a shared/deduplicated promise so a single caller's AbortSignal cancels only
 * that caller's wait without aborting the underlying shared work (StrictMode safe).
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
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

export function getErrorDescription(error: unknown): {
  title: string;
  message: string;
  needsAuth: boolean;
} {
  if (error instanceof FourPdaError) {
    switch (error.code) {
      case "AUTH_REQUIRED":
        return {
          title: "4PDA Sign-In Required",
          message: redactSecrets(error.message),
          needsAuth: true,
        };
      case "CLOUDFLARE_CHALLENGE":
        return {
          title: "Cloudflare Verification Required",
          message: redactSecrets(error.message),
          needsAuth: true,
        };
      case "INVALID_COOKIES":
        return {
          title: "Invalid Session Cookies",
          message: redactSecrets(error.message),
          needsAuth: true,
        };
      case "CSRF_MISSING":
        return {
          title: "Session Verification Needed",
          message: redactSecrets(error.message),
          needsAuth: true,
        };
      case "TIMEOUT":
        return {
          title: "Request Timed Out",
          message: `${redactSecrets(error.message)} Check your network connection or HTTP Proxy URL in Extension Preferences.`,
          needsAuth: false,
        };
      case "PROXY_ERROR":
        return {
          title: "Proxy Connection Failed",
          message: redactSecrets(error.message),
          needsAuth: false,
        };
      default:
        return {
          title: error.status ? `4PDA Error (HTTP ${error.status})` : "4PDA Request Failed",
          message: redactSecrets(error.message),
          needsAuth: false,
        };
    }
  }

  if (error instanceof Error) {
    return {
      title: "Request Failed",
      message: redactSecrets(error.message || "Unexpected error while contacting 4pda.to."),
      needsAuth: false,
    };
  }

  return {
    title: "Request Failed",
    message: redactSecrets(String(error || "Unexpected error while contacting 4pda.to.")),
    needsAuth: false,
  };
}
