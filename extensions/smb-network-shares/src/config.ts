import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { SmbConfig, SmbServer } from "./types";

const STORAGE_KEY = "smb-network-shares-config";

type Prefs = {
  configFolder?: string;
  useAlternateAddresses?: boolean;
};

function emptyConfig(): SmbConfig {
  return { servers: [], updatedAt: new Date().toISOString() };
}

function configPath(folder: string): string {
  return join(folder, "config.json");
}

function parseConfig(raw: string): SmbConfig {
  const data = JSON.parse(raw) as SmbConfig;
  if (!data || !Array.isArray(data.servers)) {
    return emptyConfig();
  }
  return {
    updatedAt: data.updatedAt,
    servers: data.servers.map((s: SmbServer) => ({
      id: s.id,
      label: s.label || s.host,
      host: s.host,
      username: s.username || "",
      altHosts: Array.isArray(s.altHosts) ? s.altHosts.filter(Boolean) : [],
      shares: Array.isArray(s.shares) ? s.shares.filter(Boolean) : [],
    })),
  };
}

/** Prefer JSON updatedAt (same clock for file + LocalStorage). */
function configUpdatedMs(cfg: SmbConfig): number {
  if (cfg.updatedAt) {
    const t = Date.parse(cfg.updatedAt);
    if (!Number.isNaN(t)) return t;
  }
  return 0;
}

export async function loadConfig(): Promise<SmbConfig> {
  const { configFolder } = getPreferenceValues<Prefs>();
  let fileConfig: SmbConfig | null = null;

  if (configFolder && existsSync(configPath(configFolder))) {
    try {
      fileConfig = parseConfig(readFileSync(configPath(configFolder), "utf8"));
    } catch {
      fileConfig = null;
    }
  }

  const stored = await LocalStorage.getItem<string>(STORAGE_KEY);
  let localConfig: SmbConfig | null = null;
  if (stored) {
    try {
      localConfig = parseConfig(stored);
    } catch {
      localConfig = null;
    }
  }

  if (fileConfig && localConfig) {
    const winner = configUpdatedMs(fileConfig) >= configUpdatedMs(localConfig) ? fileConfig : localConfig;
    await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(winner));
    return winner;
  }
  if (fileConfig) {
    await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(fileConfig));
    return fileConfig;
  }
  if (localConfig) {
    return localConfig;
  }
  return emptyConfig();
}

export async function saveConfig(config: SmbConfig): Promise<void> {
  const next: SmbConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
    servers: config.servers.map((s) => ({
      ...s,
      altHosts: (s.altHosts || []).map((h) => h.trim()).filter(Boolean),
      shares: (s.shares || []).filter(Boolean),
    })),
  };
  const json = JSON.stringify(next, null, 2);
  await LocalStorage.setItem(STORAGE_KEY, json);

  const { configFolder } = getPreferenceValues<Prefs>();
  if (configFolder) {
    mkdirSync(configFolder, { recursive: true });
    writeFileSync(configPath(configFolder), json, "utf8");
  }
}

export function hostsForServer(server: SmbServer): string[] {
  // Display labels are UI only. Use the configured primary route, then alternates.
  const hosts = [server.host, ...(server.altHosts || [])];
  return [...new Set(hosts.map((h) => h.trim()).filter(Boolean))];
}

/** Addresses that network operations may try, honoring the user's global preference. */
export function connectionHostsForServer(server: SmbServer): string[] {
  const { useAlternateAddresses } = getPreferenceValues<Prefs>();
  if (useAlternateAddresses === false) return [server.host.trim()].filter(Boolean);
  return hostsForServer(server);
}

export function connectionHostCandidates(host: string, altHosts: string[] = []): string[] {
  const { useAlternateAddresses } = getPreferenceValues<Prefs>();
  if (useAlternateAddresses === false) return [host.trim()].filter(Boolean);
  return listHostCandidates(host, altHosts);
}

/** Include legacy display-name mount hints so existing volumes remain recognizable. */
export function mountHostHintsForServer(server: SmbServer): string[] {
  const hints = hostsForServer(server);
  const label = (server.label || "").trim();
  if (label && !/\s/.test(label)) {
    hints.push(label);
    if (!label.includes(".")) hints.push(`${label}.local`);
  }
  return [...new Set(hints)];
}

/** SMB address candidates, preserving primary-first order. */
export function listHostCandidates(host: string, altHosts: string[] = []): string[] {
  return hostsForServer({
    id: "",
    label: host,
    host,
    username: "",
    altHosts,
    shares: [],
  });
}
