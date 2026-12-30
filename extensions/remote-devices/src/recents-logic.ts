import { normalizeRdpFilePath } from "./devices-logic";
import {
  normalizeAnyDeskTarget,
  normalizeCustomUrl,
  normalizeHost,
  normalizePort,
  normalizeProtocol,
  normalizeRustDeskTarget,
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
  port?: number;
  username?: string;
  rdpFile?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
  openedAt: number;
};

export function recentStorageKey(
  protocol: RemoteProtocol,
  target: string,
): string {
  return `${recentPrefix}${protocol}:${target.toLowerCase()}`;
}

export function parseRecentValue(
  key: string,
  value: unknown,
): RecentConnection | undefined {
  if (!key.startsWith(recentPrefix) || typeof value !== "string") {
    return undefined;
  }

  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    const protocol =
      typeof parsed.protocol === "string"
        ? normalizeProtocol(parsed.protocol)
        : undefined;
    const label =
      typeof parsed.label === "string" && parsed.label.trim()
        ? parsed.label.trim()
        : undefined;
    const target =
      typeof parsed.target === "string" && parsed.target.trim()
        ? parsed.target.trim()
        : undefined;
    const openedAt =
      typeof parsed.openedAt === "number" && Number.isFinite(parsed.openedAt)
        ? parsed.openedAt
        : undefined;

    if (!protocol || !label || !target || openedAt === undefined) {
      return undefined;
    }

    const host =
      typeof parsed.host === "string" ? normalizeHost(parsed.host) : undefined;
    const port =
      typeof parsed.port === "number" || typeof parsed.port === "string"
        ? normalizePort(parsed.port)
        : undefined;
    const username =
      typeof parsed.username === "string"
        ? normalizeUsername(parsed.username)
        : undefined;
    const rdpFile =
      typeof parsed.rdpFile === "string"
        ? normalizeRdpFilePath(parsed.rdpFile)
        : undefined;
    const rustdeskId =
      typeof parsed.rustdeskId === "string"
        ? normalizeRustDeskTarget(parsed.rustdeskId)
        : undefined;
    const anydeskId =
      typeof parsed.anydeskId === "string"
        ? normalizeAnyDeskTarget(parsed.anydeskId)
        : undefined;
    const customUrl =
      typeof parsed.customUrl === "string"
        ? normalizeCustomUrl(parsed.customUrl)
        : undefined;

    return {
      key,
      label,
      protocol,
      target,
      ...(host ? { host } : {}),
      ...(port ? { port } : {}),
      ...(username ? { username } : {}),
      ...(rdpFile ? { rdpFile } : {}),
      ...(rustdeskId ? { rustdeskId } : {}),
      ...(anydeskId ? { anydeskId } : {}),
      ...(customUrl ? { customUrl } : {}),
      openedAt,
    };
  } catch {
    return undefined;
  }
}

export function sortRecents(recents: RecentConnection[]): RecentConnection[] {
  return [...recents].sort(
    (a, b) =>
      b.openedAt - a.openedAt ||
      a.protocol.localeCompare(b.protocol) ||
      a.target.localeCompare(b.target),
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

  const sorted = sortRecents(parsed);
  const recents = sorted.slice(0, limit);
  for (const overflow of sorted.slice(limit)) {
    staleKeys.push(overflow.key);
  }

  return { recents, staleKeys };
}
