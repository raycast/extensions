import type { ModelRef } from "./model";

export type CatalogStatus = "ready" | "missing" | "io-error" | "parse-error" | "empty";

export type CatalogResult =
  | { status: "ready"; path: string; models: ModelRef[]; issues: string[] }
  | { status: Exclude<CatalogStatus, "ready">; path: string; message: string; issues?: string[] };
