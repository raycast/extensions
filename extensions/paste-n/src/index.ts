import { MAX_HISTORY_ITEMS, type PasteOrder } from "./constants.ts";
import { countsFor, failure, preparePaste } from "./helpers.ts";
import type { ClipboardPort, PasteConfig, PasteOperation, PasteResult } from "./types.ts";

export { decodeSeparator, parsePasteOrder, pasteOrderOptions } from "./helpers.ts";
export type { PasteOrder } from "./constants.ts";
export type {
  ClipboardPort,
  PasteConfig,
  PasteFormat,
  PasteOperation,
  PasteResult,
} from "./types.ts";

export function createPaste(
  clipboard: ClipboardPort,
  { max = MAX_HISTORY_ITEMS, separator }: PasteConfig = {},
): PasteOperation {
  const counts = Object.freeze(countsFor(max));

  async function pasteLast(count: number, order: PasteOrder): Promise<PasteResult> {
    if (!counts.includes(count)) {
      return failure("invalid-count");
    }

    // Wait for every read, including synchronous adapter failures, before releasing the operation.
    const reads = await Promise.allSettled(
      Array.from({ length: count }, async (_, offset) => clipboard.readText(offset)),
    );
    const prepared = preparePaste(reads, { order, separator });
    if (!prepared.ok) return prepared;

    try {
      await clipboard.pasteText(prepared.text);
      return { ok: true };
    } catch {
      return failure("paste-failed");
    }
  }

  return Object.freeze({ counts, pasteLast });
}
