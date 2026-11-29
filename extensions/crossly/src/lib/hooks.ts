import { useCachedPromise } from "@raycast/utils";

import { type ListEnvelope, type PlatformAccount, type PlatformConnection, type PlatformInfo, request } from "./api";
import { titleCase } from "./format";

/** Marketplace id → display name, from GET /v1/platforms (falls back to the id, title-cased). */
export function usePlatformNames() {
  const { data } = useCachedPromise(
    async () => {
      const res = await request<ListEnvelope<PlatformInfo>>("GET", "/platforms");
      return Object.fromEntries(res.data.map((p) => [p.id, p.name])) as Record<string, string>;
    },
    [],
    { keepPreviousData: true, onError: () => undefined },
  );
  return (id: string) => data?.[id] ?? (id === "crossly" ? "Crossly" : titleCase(id));
}

export interface ConnectedMarketplace {
  id: string;
  /** e.g. "@closetname" for a cookie account, the shop URL for an OAuth one. */
  detail: string | null;
}

/** Marketplaces the seller can post to: connected cookie accounts (GET /v1/accounts) + active OAuth connections (GET /v1/connections). */
export function useConnectedMarketplaces() {
  return useCachedPromise(
    async () => {
      const [accounts, connections] = await Promise.all([
        request<ListEnvelope<PlatformAccount>>("GET", "/accounts"),
        request<ListEnvelope<PlatformConnection>>("GET", "/connections"),
      ]);
      const byId = new Map<string, ConnectedMarketplace>();
      for (const a of accounts.data) {
        // 'archived' = removed by the seller; 'needs_reauth' still posts once they log back in, so it stays.
        if (a.status === "archived" || byId.has(a.platform)) continue;
        const who = a.platformUsername ? `@${a.platformUsername}` : a.label;
        byId.set(a.platform, { id: a.platform, detail: a.status === "needs_reauth" ? "needs re-login" : who });
      }
      for (const c of connections.data) {
        if (!c.isActive || byId.has(c.platform)) continue;
        byId.set(c.platform, { id: c.platform, detail: c.shopUrl });
      }
      return [...byId.values()];
    },
    [],
    { keepPreviousData: true },
  );
}
