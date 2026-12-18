import type { HttpFetchError } from "../agents/http.ts";

/** One OpenCode Go limit. `percent` is the share used (0–100); `resetsAt` is ISO time, when reported. */
export type OpencodegoWindowUsage = {
  /** Reported but not used; optional so a response without it still parses. */
  readonly status?: string;
  readonly percent: number;
  readonly resetsAt: string | null;
};

/** The three limits a Go subscription has: a rolling 5-hour window, the week, and the month. */
export type OpencodegoUsage = Readonly<Record<"rolling" | "weekly" | "monthly", OpencodegoWindowUsage>>;

/**
 * Transport failures from the shared HTTP helper, plus what only this provider can tell: no key, an
 * unreadable answer, or a valid key whose account has no Go subscription (`forbidden`).
 */
type OpencodegoErrorKind = HttpFetchError["type"] | "not_configured" | "forbidden" | "parse_error";

export type OpencodegoError = {
  type: OpencodegoErrorKind;
  message: string;
  /** When the provider asked us to come back, as epoch ms. */
  retryAt?: number;
};
