export type ApiErrorKind = "offline" | "rate-limited" | "no-route" | "bad-request" | "server" | "invalid-response";

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    /** Unix milliseconds before which no new request is made (rate limit only). */
    readonly retryAt?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ErrorText {
  title: string;
  description: string;
}

export function describeError(error: unknown, now = Date.now()): ErrorText {
  if (!(error instanceof ApiError)) {
    return { title: "Something Went Wrong", description: error instanceof Error ? error.message : String(error) };
  }
  switch (error.kind) {
    case "offline":
      return { title: "Cannot Reach iRail", description: "Check your internet connection, then retry." };
    case "rate-limited": {
      const seconds = Math.max(1, Math.ceil(((error.retryAt ?? now) - now) / 1000));
      return { title: "Too Many Requests (429)", description: `iRail asked us to slow down. Retry in ${seconds} s.` };
    }
    case "no-route":
      return { title: "No Journey Found", description: "iRail found no connection between these stations." };
    case "bad-request":
      return { title: "iRail Rejected the Request", description: error.message };
    case "server":
      return { title: "iRail API Error", description: error.message };
    case "invalid-response":
      return { title: "Unexpected iRail Response", description: error.message };
  }
}
