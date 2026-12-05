import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { SmbConfig, SmbServer } from "./types";

const STORAGE_KEY = "smb-network-shares-config";

function configPath(folder: string): string {
  return join(folder, "config.json");
}

function parseConfig(raw: string): SmbConfig {
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== "object" || !Array.isArray((data as SmbConfig).servers)) {
    throw new Error("Invalid Network Shares config shape");
  }
  const candidate = data as SmbConfig;
  if (candidate.updatedAt !== undefined && typeof candidate.updatedAt !== "string") {
    throw new Error("Invalid Network Shares config timestamp");
  }
  const validServers = candidate.servers.every(
    (server) =>
      server &&
      typeof server === "object" &&
      typeof server.id === "string" &&
      typeof server.host === "string" &&
      (server.label === undefined || typeof server.label === "string") &&
      (server.username === undefined || typeof server.username === "string") &&
      (server.altHosts === undefined ||
        (Array.isArray(server.altHosts) && server.altHosts.every((host) => typeof host === "string"))) &&
      (server.shares === undefined ||
        (Array.isArray(server.shares) && server.shares.every((share) => typeof share === "string"))),
  );
  if (!validServers) {
    throw new Error("Invalid Network Shares server entry");
  }
  return {
    updatedAt: candidate.updatedAt,
    servers: candidate.servers.map((s: SmbServer) => ({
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
  const { configFolder } = getPreferenceValues<Preferences>();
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
    // Seed a newly selected sync folder once. Never overwrite an existing file
    // that failed validation; it may contain recoverable user data.
    if (configFolder && !existsSync(configPath(configFolder))) {
      mkdirSync(configFolder, { recursive: true });
      writeFileSync(configPath(configFolder), JSON.stringify(localConfig, null, 2), "utf8");
    }
    return localConfig;
  }
  return { servers: [], updatedAt: new Date().toISOString() };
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

  const { configFolder } = getPreferenceValues<Preferences>();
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
  const { useAlternateAddresses } = getPreferenceValues<Preferences>();
  if (useAlternateAddresses === false) return [server.host.trim()].filter(Boolean);
  return hostsForServer(server);
}

export function connectionHostCandidates(host: string, altHosts: string[] = []): string[] {
  const { useAlternateAddresses } = getPreferenceValues<Preferences>();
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
