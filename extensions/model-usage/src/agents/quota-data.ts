import { z } from "zod";
import type { HttpFetchError } from "./http.ts";

export const quotaNumber = z
  .union([
    z.number(),
    z
      .string()
      .trim()
      .regex(/^-?\d+(\.\d+)?$/)
      .transform(Number),
  ])
  .pipe(z.number());

export interface QuotaWindow {
  label: string;
  remaining: number | null;
  resetsAt?: string | null;
  /** Shown instead of a bar when there is no measured limit. */
  note?: string;
}

export interface QuotaSummary {
  account?: string | null;
  plan?: string | null;
  windows: QuotaWindow[];
  extras?: { label: string; value: string }[];
  /** Sidebar reading for providers without a percentage, e.g. a dollar balance. */
  fallback?: string;
  memory?: number;
  purchased?: number;
}

export type QuotaError = HttpFetchError | { type: "not_configured" | "parse_error"; message: string };
export type QuotaResult = { usage: QuotaSummary; error: null } | { usage: null; error: QuotaError };
