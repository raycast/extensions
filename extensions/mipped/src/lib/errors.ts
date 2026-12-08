export type MippedErrorCode =
  | "AUTH_REQUIRED"
  | "CLOUDFLARE_CHALLENGE"
  | "CSRF_ERROR"
  | "INVALID_COOKIES"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "PROXY_ERROR"
  | "TIMEOUT"
  | "SIZE_LIMIT"
  | "NETWORK_ERROR"
  | "XENFORO_ERROR"
  | "HTTP_ERROR";

export interface MippedErrorOptions {
  code: MippedErrorCode;
  status?: number;
  url?: string;
  hint?: string;
  preDelivery?: boolean;
  cause?: unknown;
}

export class MippedError extends Error {
  readonly code: MippedErrorCode;
  readonly status?: number;
  readonly url?: string;
  readonly hint?: string;
  readonly preDelivery: boolean;

  constructor(message: string, opts: MippedErrorOptions) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = "MippedError";
    this.code = opts.code;
    this.status = opts.status;
    this.url = opts.url;
    this.hint = opts.hint;
    this.preDelivery = Boolean(opts.preDelivery);
  }
}

export function createAbortError(signal?: AbortSignal): Error {
  const reason = signal?.reason;
  if (reason instanceof Error) {
    if (reason.name === "AbortError") return reason;
  }
  const err = new Error(typeof reason === "string" && reason ? reason : "The operation was aborted.");
  err.name = "AbortError";
  return err;
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; code?: string };
  return e.name === "AbortError" || e.code === "ABORT_ERR";
}

/**
 * Races a shared/deduplicated promise against a caller's AbortSignal without
 * letting one caller's abort cancel or poison the shared promise for siblings.
 */
export function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(createAbortError(signal));

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError(signal));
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

export function getErrorDescription(err: unknown): { title: string; message: string } {
  if (err instanceof MippedError) {
    switch (err.code) {
      case "AUTH_REQUIRED":
        return {
          title: "Sign-In Required",
          message:
            err.hint ||
            err.message ||
            "Import fresh mipped.com cookies via My Mipped (Clipboard Import or Cookie Manager) or Extension Preferences.",
        };
      case "CLOUDFLARE_CHALLENGE":
        return {
          title: "Cloudflare Challenge Required",
          message:
            err.hint ||
            "Mipped/Cloudflare challenged this request. Open mipped.com/f/ in your browser, copy fresh cookies (including cf_clearance), and set a matching Custom User-Agent or import a cookies.json bundle.",
        };
      case "CSRF_ERROR":
        return {
          title: "Security Token Expired",
          message:
            err.hint || "Mipped rejected the request security token. Please try the action again to use a fresh token.",
        };
      case "INVALID_COOKIES":
        return {
          title: "Invalid Session Cookies",
          message:
            err.hint ||
            err.message ||
            "Check your pasted cookies, Cookie File path, or Session Cookies preference in Extension Preferences.",
        };
      case "PROXY_ERROR":
        return {
          title: "Proxy Connection Error",
          message: err.hint || err.message,
        };
      case "RATE_LIMITED":
        return {
          title: "Mipped Rate Limit",
          message: err.hint || err.message || "Mipped temporarily rate-limited requests. Wait a few seconds and retry.",
        };
      case "TIMEOUT":
        return {
          title: "Request Timed Out",
          message: err.hint || err.message || "mipped.com did not respond in time. Try refreshing or check your proxy.",
        };
      case "NOT_FOUND":
        return {
          title: "Not Found on Mipped",
          message: err.message || "The requested thread, post, or member could not be found.",
        };
      case "XENFORO_ERROR":
        return {
          title: "Mipped Returned an Error",
          message: err.message,
        };
      default:
        return {
          title: "Mipped Request Failed",
          message: err.hint ? `${err.message} ${err.hint}` : err.message,
        };
    }
  }

  if (err instanceof Error) {
    return {
      title: "Mipped Error",
      message: err.message || "An unexpected error occurred.",
    };
  }

  return {
    title: "Mipped Error",
    message: String(err || "An unexpected error occurred."),
  };
}
