import { useCachedState } from "@raycast/utils";
import type { AuthFile, ConnectionId } from "../api";
import type { QuotaResult } from "../quota";

export type ProviderSnapshot = {
  accounts: AuthFile[];
  providers: { provider: string; indices: (string | null)[] }[];
  quotas: Record<string, QuotaResult>;
};

// Both the widget and Accounts can render the last completed widget run before any network I/O.
export function useProviderSnapshot(connection: ConnectionId) {
  return useCachedState<ProviderSnapshot | undefined>(connection, undefined, { cacheNamespace: "provider-snapshot" });
}
