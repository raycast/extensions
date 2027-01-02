import { normalizeRdpFilePath } from "./devices-logic";
import {
  normalizeAnyDeskTarget,
  normalizeCustomUrl,
  normalizeHost,
  normalizePort,
  normalizeProtocol,
  normalizeRustDeskTarget,
  normalizeSshDestination,
  normalizeUsername,
  RemoteProtocol,
} from "./protocols";

export const recentPrefix = "recent:";
export const recentLimit = 10;

export type RecentConnection = {
  key: string;
  label: string;
  protocol: RemoteProtocol;
  target: string;
  host?: string;
  sshAlias?: string;
  port?: number;
  username?: string;
  rdpFile?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
  openedAt: number;
};

export function recentFieldsForProtocol(
  protocol: RemoteProtocol,
  fields: {
    host?: string;
    port?: number;
    username?: string;
    rdpFile?: string;
    rustdeskId?: string;
    anydeskId?: string;
    customUrl?: string;
  },
): {
  host?: string;
  port?: number;
  username?: string;
  rdpFile?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
} {
  switch (protocol) {
    case "rdp":
      return {
        ...(fields.host ? { host: fields.host } : {}),
        ...(fields.port ? { port: fields.port } : {}),
        ...(fields.username ? { username: fields.username } : {}),
        ...(fields.rdpFile ? { rdpFile: fields.rdpFile } : {}),
      };
    case "rustdesk":
      return {
        ...(fields.host ? { host: fields.host } : {}),
        ...(fields.port ? { port: fields.port } : {}),
        ...(fields.host && fields.username ? { username: fields.username } : {}),
        ...(fields.rustdeskId ? { rustdeskId: fields.rustdeskId } : {}),
      };
    case "anydesk":
      return fields.anydeskId ? { anydeskId: fields.anydeskId } : {};
    case "ssh":
    case "vnc":
      return {
        ...(fields.host ? { host: fields.host } : {}),
        ...(fields.port ? { port: fields.port } : {}),
        ...(fields.username ? { username: fields.username } : {}),
      };
    case "url":
      return fields.customUrl ? { customUrl: fields.customUrl } : {};
  }
}

export function recentStorageKey(protocol: RemoteProtocol, target: string): string {
  // Old keys folded the entire target. Keep new entries separate until old records are deduplicated.
  let identity = target;
  if (protocol === "ssh" || protocol === "vnc") {
    const hostStart = target.lastIndexOf("@") + 1;
    identity = target.slice(0, hostStart) + target.slice(hostStart).toLowerCase();
  } else if (protocol !== "url" && protocol !== "rdp") {
    identity = target.toLowerCase();
  }
  return `${recentPrefix}v2:${protocol}:${identity}`;
}

export function serializeRecentValue(record: RecentConnection): string {
  return JSON.stringify({
    label: record.label,
    protocol: record.protocol,
    target: record.target,
    ...recentFieldsForProtocol(record.protocol, record),
    openedAt: record.openedAt,
  });
}

export function recentNeedsRewrite(value: unknown, record: RecentConnection): boolean {
  return typeof value === "string" && value !== serializeRecentValue(record);
}

export function parseRecentValue(key: string, value: unknown): RecentConnection | undefined {
  if (!key.startsWith(recentPrefix) || typeof value !== "string") {
    return undefined;
  }

  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    const protocol = typeof parsed.protocol === "string" ? normalizeProtocol(parsed.protocol) : undefined;
    const label = typeof parsed.label === "string" && parsed.label.trim() ? parsed.label.trim() : undefined;
    const target = typeof parsed.target === "string" && parsed.target.trim() ? parsed.target.trim() : undefined;
    const openedAt =
      typeof parsed.openedAt === "number" && Number.isFinite(parsed.openedAt) ? parsed.openedAt : undefined;

    if (!protocol || !label || !target || openedAt === undefined) {
      return undefined;
    }

    const normalizeDestination = protocol === "ssh" ? normalizeSshDestination : normalizeHost;
    const host = typeof parsed.host === "string" ? normalizeDestination(parsed.host) : undefined;
    const port =
      typeof parsed.port === "number" || typeof parsed.port === "string" ? normalizePort(parsed.port) : undefined;
    const username = typeof parsed.username === "string" ? normalizeUsername(parsed.username) : undefined;
    const rdpFile = typeof parsed.rdpFile === "string" ? normalizeRdpFilePath(parsed.rdpFile) : undefined;
    const rustdeskId = typeof parsed.rustdeskId === "string" ? normalizeRustDeskTarget(parsed.rustdeskId) : undefined;
    const anydeskId = typeof parsed.anydeskId === "string" ? normalizeAnyDeskTarget(parsed.anydeskId) : undefined;
    const customUrl = typeof parsed.customUrl === "string" ? normalizeCustomUrl(parsed.customUrl) : undefined;
    const used = recentFieldsForProtocol(protocol, {
      host,
      port,
      username,
      rdpFile,
      rustdeskId,
      anydeskId,
      customUrl,
    });

    return {
      key,
      label,
      protocol,
      target,
      ...used,
      openedAt,
    };
  } catch {
    return undefined;
  }
}

export function sortRecents(recents: RecentConnection[]): RecentConnection[] {
  return [...recents].sort(
    (a, b) => b.openedAt - a.openedAt || a.protocol.localeCompare(b.protocol) || a.target.localeCompare(b.target),
  );
}

export function collectRecents(
  items: Record<string, unknown>,
  limit = recentLimit,
): { recents: RecentConnection[]; staleKeys: string[] } {
  const parsed: RecentConnection[] = [];
  const staleKeys: string[] = [];

  for (const [key, value] of Object.entries(items)) {
    if (!key.startsWith(recentPrefix)) continue;
    const record = parseRecentValue(key, value);
    if (!record) {
      staleKeys.push(key);
      continue;
    }
    parsed.push(record);
  }

  const recents: RecentConnection[] = [];
  const seen = new Set<string>();
  for (const record of sortRecents(parsed)) {
    const identity = recentStorageKey(record.protocol, record.target);
    if (seen.has(identity) || recents.length >= limit) {
      staleKeys.push(record.key);
      continue;
    }
    seen.add(identity);
    recents.push(record);
  }

  return { recents, staleKeys };
}
