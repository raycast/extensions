import type { HttpFetchError } from "../agents/http.ts";

export interface MistralAllowance {
  name: "Vibe & Studio" | "API";
  percentageRemaining: number;
  resetAt: string | null;
}

export type MistralUsage = MistralAllowance[];

export interface MistralError extends Omit<HttpFetchError, "type"> {
  type: HttpFetchError["type"] | "not_configured" | "parse_error";
}
