import { useCachedState } from "@raycast/utils";
import type { AuthFile, ConnectionId } from "../api";
import type { QuotaResult } from "../quota";

export type ProviderSnapshot = {
  refreshedAt: number;
  connectionError?: string;
  hiddenIds: string[];
  accounts: AuthFile[];
  providers: { provider: string; indices: (string | null)[] }[];
  quotas: Record<string, QuotaResult>;
};

// Both the widget and Accounts can render the last completed widget run before any network I/O.
export function useProviderSnapshot(connection: ConnectionId) {
  return useCachedState<ProviderSnapshot | undefined>(connection, undefined, { cacheNamespace: "provider-snapshot" });
}

// Leave a margin before the scheduled 15-minute refresh. Reopening the widget never extends this window.
const SNAPSHOT_REUSE_MS = 14 * 60_000;

export function canReuseSnapshot(snapshot: ProviderSnapshot, hiddenIds: string[], now = Date.now()) {
  if (snapshot.connectionError) return false;
  const age = now - snapshot.refreshedAt;
  if (!(age >= 0 && age < SNAPSHOT_REUSE_MS)) return false;
  if (snapshot.hiddenIds.length !== hiddenIds.length || hiddenIds.some((id) => !snapshot.hiddenIds.includes(id)))
    return false;

  return Object.values(snapshot.quotas).every(
    ({ quota, error }) => !error && !quota?.windows.some(({ resetsAt }) => resetsAt !== null && resetsAt <= now),
  );
}
