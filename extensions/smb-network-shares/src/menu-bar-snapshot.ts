import { Cache } from "@raycast/api";
import { loadConfig, mountHostHintsForServer } from "./config";
import { mountedShareCounts, serverReachability } from "./share-status";
import { isShareMounted, listSmbMounts } from "./smb";
import { SmbServer } from "./types";

const cache = new Cache({ namespace: "network-shares-menu" });
export const MENU_SNAPSHOT_KEY = "menu-snapshot-v1";
export const BROWSE_INTENT_KEY = "browse-share-intent";

export type ShareSnap = {
  name: string;
  mounted: boolean;
  volumePath?: string;
};

export type ServerSnap = {
  id: string;
  label: string;
  host: string;
  hostForUrl: string;
  online: boolean;
  mounted: number;
  total: number;
  shares: ShareSnap[];
};

export type AttentionItem =
  | { kind: "offline"; serverId: string; title: string }
  | { kind: "unmounted"; serverId: string; share: string; title: string };

export type MenuSnapshot = {
  builtAt: number;
  buildMs: number;
  treeMs: number;
  servers: ServerSnap[];
  attention: AttentionItem[];
  totals: { mounted: number; total: number };
  problemCount: number;
};

export type BrowseIntent = {
  serverId: string;
  serverLabel: string;
  hostForUrl: string;
  share: string;
  volumePath: string;
  relativePath: string;
};

export async function buildMenuSnapshot(): Promise<MenuSnapshot> {
  const t0 = Date.now();
  const config = await loadConfig();
  const mounts = await listSmbMounts();
  const servers: ServerSnap[] = [];
  const attention: AttentionItem[] = [];
  let mountedTotal = 0;
  let shareTotal = 0;

  for (const server of config.servers) {
    const reach = await serverReachability(server);
    const counts = mountedShareCounts(server, mounts);
    const mountHints = mountHostHintsForServer(server);
    const hostForUrl = reach.hostUsed || server.host;
    const shares: ShareSnap[] = server.shares.map((name) => {
      const hit = isShareMounted(mounts, mountHints, name);
      return { name, mounted: !!hit, volumePath: hit?.volumePath };
    });

    mountedTotal += counts.mounted;
    shareTotal += counts.total;

    servers.push({
      id: server.id,
      label: server.label,
      host: server.host,
      hostForUrl,
      online: reach.online,
      mounted: counts.mounted,
      total: counts.total,
      shares,
    });

    if (!reach.online) {
      attention.push({ kind: "offline", serverId: server.id, title: `${server.label} · Offline` });
    } else {
      for (const s of shares) {
        if (!s.mounted) {
          attention.push({
            kind: "unmounted",
            serverId: server.id,
            share: s.name,
            title: `${s.name} · Not mounted`,
          });
        }
      }
    }
  }

  const attentionCapped = attention.slice(0, 5);

  const snapshot: MenuSnapshot = {
    builtAt: Date.now(),
    buildMs: Date.now() - t0,
    treeMs: 0,
    servers,
    attention: attentionCapped,
    totals: { mounted: mountedTotal, total: shareTotal },
    problemCount: attention.length,
  };

  cache.set(MENU_SNAPSHOT_KEY, JSON.stringify(snapshot));
  return snapshot;
}

export function loadCachedSnapshot(): MenuSnapshot | null {
  const raw = cache.get(MENU_SNAPSHOT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as MenuSnapshot;
  } catch {
    return null;
  }
}

export function setBrowseIntent(intent: BrowseIntent): void {
  cache.set(BROWSE_INTENT_KEY, JSON.stringify(intent));
}

/** Peek only — keep intent so React Strict Mode remounts still see it. */
export function takeBrowseIntent(): BrowseIntent | null {
  const raw = cache.get(BROWSE_INTENT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as BrowseIntent;
  } catch {
    return null;
  }
}

export function findServer(snapshot: MenuSnapshot, serverId: string): ServerSnap | undefined {
  return snapshot.servers.find((s) => s.id === serverId);
}

export async function getServerById(serverId: string): Promise<SmbServer | undefined> {
  const cfg = await loadConfig();
  return cfg.servers.find((s) => s.id === serverId);
}
