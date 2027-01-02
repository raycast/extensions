import { Cache } from "@raycast/api";
import type { FocusBlock } from "../lib/focus";

let cache: Cache | undefined;
function focusCache() {
  return (cache ??= new Cache({ namespace: "opentodo-focus-v2" }));
}

export function readFocusBlock(scope: string) {
  const value = focusCache().get(scope);
  if (!value) return;
  try {
    const block: FocusBlock = JSON.parse(value);
    if (
      typeof block.taskId === "string" &&
      (block.entryId === null || typeof block.entryId === "string") &&
      Number.isFinite(block.elapsedMs) &&
      block.elapsedMs >= 0 &&
      (block.durationMs === null ||
        (Number.isFinite(block.durationMs) &&
          block.durationMs > block.elapsedMs))
    )
      return block;
  } catch {
    // The running entry is still usable even if local countdown data was lost.
  }
}

export function writeFocusBlock(scope: string, block?: FocusBlock) {
  if (block) focusCache().set(scope, JSON.stringify(block));
  else focusCache().remove(scope);
}
