import type { PasteOrder } from "./constants.ts";

export type ClipboardPort = Readonly<{
  readText: (offset: number) => Promise<string | undefined>;
  pasteText: (text: string) => Promise<void>;
}>;

type ReadFailure = Readonly<{ ok: false; reason: "unavailable" | "read-failed" }>;

export type PasteResult =
  | Readonly<{ ok: true }>
  | ReadFailure
  | Readonly<{ ok: false; reason: "invalid-count" | "paste-failed" }>;

export type PasteFailureReason = Extract<PasteResult, { ok: false }>["reason"];

export type TextRead = PromiseSettledResult<string | undefined>;

export type PreparedPaste = Readonly<{ ok: true; text: string }> | ReadFailure;

export type PasteFormat = Readonly<{
  order: PasteOrder;
  separator?: string;
}>;

export type PasteConfig = Readonly<{
  max?: number;
  separator?: string;
}>;

export type PasteOperation = Readonly<{
  counts: readonly number[];
  pasteLast: (count: number, order: PasteOrder) => Promise<PasteResult>;
}>;
