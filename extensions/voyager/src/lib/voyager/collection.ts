import { callBridge, type BridgeDeps, type BridgeOutcome } from "./bridge.ts";
import { parseFolderPage, type FolderPage } from "./protocol.ts";

export type CollectionPage = FolderPage & { refreshPending?: true };

function parseCollectionPage(body: Record<string, unknown>): CollectionPage | undefined {
  const page = parseFolderPage(body);
  return page && body.refresh_pending === true ? { ...page, refreshPending: true } : page;
}

export function loadCollectionPage(deps: BridgeDeps, targetToken: string, cursor?: string) {
  return callBridge("collection.list_entries", { target_token: targetToken, cursor }, parseCollectionPage, deps);
}

/** Returns the accumulated snapshot or the failure to show. A failed page must not look like a complete result. */
export function appendCollectionPage(
  current: CollectionPage,
  next: BridgeOutcome<CollectionPage>,
): BridgeOutcome<CollectionPage> {
  if (current.refreshPending && (next.kind === "failed" || next.kind === "unreachable" || next.kind === "timed_out")) {
    return { kind: "ok", value: current };
  }
  if (next.kind === "empty") return { kind: "failed", retryable: true };
  if (next.kind !== "ok") return next;
  if (next.value.cursor === current.cursor || next.value.items.length === 0) {
    return { kind: "failed", retryable: true };
  }
  return {
    kind: "ok",
    value: { ...current, items: [...current.items, ...next.value.items], cursor: next.value.cursor },
  };
}

/** Keep the visible snapshot through transient refresh responses. */
export function shouldApplyCollectionRefresh(current: CollectionPage, next: BridgeOutcome<CollectionPage>): boolean {
  switch (next.kind) {
    case "ok":
      return !next.value.refreshPending || (current.items.length === 0 && next.value.items.length > 0);
    case "failed":
      return !next.retryable;
    case "unreachable":
    case "timed_out":
      return false;
    default:
      return true;
  }
}

/** Read enough of the replacement snapshot to keep the loaded range visible when it is swapped in. */
export async function refreshCollectionPage(
  deps: BridgeDeps,
  targetToken: string,
  displayedCount: number,
  signal?: AbortSignal,
): Promise<BridgeOutcome<CollectionPage>> {
  let outcome =
    displayedCount > 0
      ? await callBridge(
          "collection.list_entries",
          { target_token: targetToken, only_current: true },
          parseCollectionPage,
          deps,
        )
      : await loadCollectionPage(deps, targetToken);
  while (
    !signal?.aborted &&
    outcome.kind === "ok" &&
    !outcome.value.refreshPending &&
    outcome.value.cursor &&
    outcome.value.items.length < displayedCount
  ) {
    const next = await loadCollectionPage(deps, targetToken, outcome.value.cursor);
    outcome = appendCollectionPage(outcome.value, next);
  }
  return outcome;
}
