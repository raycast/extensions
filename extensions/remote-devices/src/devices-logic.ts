import {
  formatHostForAuthority,
  hasControlChar,
  normalizeAnyDeskTarget,
  normalizeCustomUrl,
  normalizeHost,
  normalizePort,
  normalizeProtocol,
  normalizeRustDeskTarget,
  normalizeSshDestination,
  normalizeUsername,
  protocolLabel,
  rustdeskLaunchTarget,
  RemoteProtocol,
} from "./protocols";

export const devicePrefix = "device:";
export const nicknameMaxLength = 40;
export const tagMaxLength = 24;

export type SavedDevice = {
  nickname: string;
  farhopId?: string;
  protocol: RemoteProtocol;
  host?: string;
  port?: number;
  username?: string;
  rdpFile?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
  pinned: boolean;
  tag?: string;
};

export type SavedDeviceRecord = Omit<SavedDevice, "nickname" | "farhopId">;

export function normalizeNickname(value: string | undefined): string | undefined {
  const nickname = value?.trim().replace(/\s+/g, " ").toLowerCase();
  if (!nickname || nickname.length > nicknameMaxLength) return undefined;
  if (!/^[a-z0-9][a-z0-9 ._:-]{0,39}$/i.test(nickname)) return undefined;
  return nickname;
}

export function normalizeTag(value: string | undefined): string | undefined {
  const tag = value?.trim().replace(/\s+/g, " ");
  if (!tag || tag.length > tagMaxLength) return undefined;
  return tag;
}

const rdpProfilePathPattern = /\.(rdp|rdpw)$/i;

export function isRdpProfilePath(value: string | undefined): boolean {
  const raw = value?.trim();
  return Boolean(raw && !hasControlChar(raw) && rdpProfilePathPattern.test(raw));
}

export function normalizeRdpFilePath(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw || !isRdpProfilePath(raw)) return undefined;
  return raw;
}

export function hasValidPrimaryTarget(record: {
  protocol: RemoteProtocol;
  host?: string;
  rdpFile?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
}): boolean {
  switch (record.protocol) {
    case "rdp":
      return Boolean(record.rdpFile || record.host);
    case "rustdesk":
      return Boolean(record.rustdeskId || record.host);
    case "anydesk":
      return Boolean(record.anydeskId);
    case "ssh":
    case "vnc":
      return Boolean(record.host);
    case "url":
      return Boolean(record.customUrl);
  }
}

export function parseDeviceValue(value: unknown): SavedDeviceRecord | undefined {
  if (typeof value !== "string") return undefined;

  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    const protocol = typeof parsed.protocol === "string" ? normalizeProtocol(parsed.protocol) : undefined;
    if (!protocol || typeof parsed.pinned !== "boolean") return undefined;

    const host =
      typeof parsed.host === "string"
        ? protocol === "ssh"
          ? normalizeSshDestination(parsed.host)
          : normalizeHost(parsed.host)
        : undefined;
    const port =
      typeof parsed.port === "number" || typeof parsed.port === "string" ? normalizePort(parsed.port) : undefined;
    const username = typeof parsed.username === "string" ? normalizeUsername(parsed.username) : undefined;
    const rdpFile = typeof parsed.rdpFile === "string" ? normalizeRdpFilePath(parsed.rdpFile) : undefined;
    const rustdeskId = typeof parsed.rustdeskId === "string" ? normalizeRustDeskTarget(parsed.rustdeskId) : undefined;
    const anydeskId = typeof parsed.anydeskId === "string" ? normalizeAnyDeskTarget(parsed.anydeskId) : undefined;
    const customUrl = typeof parsed.customUrl === "string" ? normalizeCustomUrl(parsed.customUrl) : undefined;
    const tag = typeof parsed.tag === "string" ? normalizeTag(parsed.tag) : undefined;

    const record: SavedDeviceRecord = {
      protocol,
      pinned: parsed.pinned,
      ...(host ? { host } : {}),
      ...(port ? { port } : {}),
      ...(username ? { username } : {}),
      ...(rdpFile ? { rdpFile } : {}),
      ...(rustdeskId ? { rustdeskId } : {}),
      ...(anydeskId ? { anydeskId } : {}),
      ...(customUrl ? { customUrl } : {}),
      ...(tag ? { tag } : {}),
    };

    if (!hasValidPrimaryTarget(record)) return undefined;
    return record;
  } catch {
    return undefined;
  }
}

export function serializeDeviceValue(record: SavedDeviceRecord): string {
  const payload: SavedDeviceRecord = {
    protocol: record.protocol,
    pinned: record.pinned,
    ...(record.host ? { host: record.host } : {}),
    ...(record.port ? { port: record.port } : {}),
    ...(record.username ? { username: record.username } : {}),
    ...(record.rdpFile ? { rdpFile: record.rdpFile } : {}),
    ...(record.rustdeskId ? { rustdeskId: record.rustdeskId } : {}),
    ...(record.anydeskId ? { anydeskId: record.anydeskId } : {}),
    ...(record.customUrl ? { customUrl: record.customUrl } : {}),
    ...(normalizeTag(record.tag) ? { tag: normalizeTag(record.tag) } : {}),
  };
  return JSON.stringify(payload);
}

export function nicknameFromStorageKey(key: string): string | undefined {
  if (!key.startsWith(devicePrefix)) return undefined;
  const nickname = key.slice(devicePrefix.length);
  return normalizeNickname(nickname) === nickname ? nickname : undefined;
}

export function sortDevices(devices: SavedDevice[]): SavedDevice[] {
  return [...devices].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.nickname.localeCompare(b.nickname));
}

export function collectDevices(items: Record<string, unknown>): SavedDevice[] {
  const devices: SavedDevice[] = [];
  for (const [key, value] of Object.entries(items)) {
    const nickname = nicknameFromStorageKey(key);
    if (!nickname) continue;
    const record = parseDeviceValue(value);
    if (!record) continue;
    devices.push({ nickname, ...record });
  }
  return sortDevices(devices);
}

export function findDeviceByNickname(devices: SavedDevice[], query: string | undefined): SavedDevice | undefined {
  const nickname = normalizeNickname(query);
  if (!nickname) return undefined;
  return devices.find((device) => device.nickname === nickname);
}

export function deviceAddress(device: SavedDeviceRecord): string | undefined {
  if (device.protocol === "url") return device.customUrl;
  if (device.protocol === "anydesk") return device.anydeskId;
  if (device.protocol === "rustdesk") return rustdeskLaunchTarget(device);
  if (device.protocol === "rdp" && device.rdpFile) return device.rdpFile;
  return device.host && device.port ? formatHostForAuthority(device.host, device.port) : device.host;
}

export function deviceSummary(device: SavedDeviceRecord): string {
  const address = deviceAddress(device) ?? "";
  if (device.protocol === "url" || (device.protocol === "rdp" && device.rdpFile)) return address;
  if (device.protocol === "anydesk" || device.protocol === "rustdesk") {
    const alternate = device.protocol === "anydesk" || device.rustdeskId;
    return alternate && device.host && device.host !== address ? `${address} · ${device.host}` : address;
  }
  return device.username && address ? `${device.username}@${address}` : address;
}

export function deviceSearchHaystack(device: SavedDevice): string[] {
  const terms = [device.nickname, device.protocol, protocolLabel(device.protocol)];
  if (device.host) terms.push(device.host);
  if (device.username) terms.push(device.username);
  if (device.rustdeskId) terms.push(device.rustdeskId);
  if (device.anydeskId) terms.push(device.anydeskId);
  if (device.rdpFile) terms.push(device.rdpFile);
  if (device.customUrl) terms.push(device.customUrl);
  if (device.tag) terms.push(device.tag);
  return terms;
}
