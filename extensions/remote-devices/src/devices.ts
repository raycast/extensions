import { LocalStorage } from "@raycast/api";
import {
  collectDevices,
  devicePrefix,
  hasValidPrimaryTarget,
  normalizeNickname,
  normalizeRdpFilePath,
  normalizeTag,
  parseDeviceValue,
  SavedDevice,
  SavedDeviceRecord,
  serializeDeviceValue,
} from "./devices-logic";
import { farhopBackendReady } from "./farhop-backend";
import { readFarhopJson } from "./farhop-cli";
import { FarhopDevice, farhopDeviceId, findFarhopDevice, mapFarhopDevices, toFarhopDeviceInput } from "./farhop-map";
import {
  normalizeAnyDeskTarget,
  normalizeCustomUrl,
  normalizeHost,
  normalizePort,
  normalizeRustDeskTarget,
  normalizeSshDestination,
  normalizeUsername,
  RemoteProtocol,
} from "./protocols";

export type { SavedDevice };
export {
  deviceAddress,
  deviceSearchHaystack,
  deviceSummary,
  findDeviceByNickname,
  nicknameMaxLength,
  normalizeNickname,
  normalizeTag,
  tagMaxLength,
} from "./devices-logic";

async function readDeviceRecord(nickname: string): Promise<SavedDeviceRecord | undefined> {
  const value = await LocalStorage.getItem(devicePrefix + nickname);
  return parseDeviceValue(value);
}

async function listFarhopDevices(): Promise<FarhopDevice[]> {
  const devices = await readFarhopJson<unknown>("list-devices");
  return Array.isArray(devices) ? (devices as FarhopDevice[]) : [];
}

async function readFarhopDeviceRecord(
  nickname: string,
): Promise<{ id: string; record: SavedDeviceRecord } | undefined> {
  const match = findFarhopDevice(await listFarhopDevices(), nickname);
  const mapped = match ? mapFarhopDevices([match])[0] : undefined;
  const id = match ? farhopDeviceId(match) : undefined;
  if (!mapped || !id) return undefined;
  return {
    id,
    record: {
      protocol: mapped.protocol,
      pinned: mapped.pinned,
      ...(mapped.host ? { host: mapped.host } : {}),
      ...(mapped.port ? { port: mapped.port } : {}),
      ...(mapped.username ? { username: mapped.username } : {}),
      ...(mapped.rdpFile ? { rdpFile: mapped.rdpFile } : {}),
      ...(mapped.rustdeskId ? { rustdeskId: mapped.rustdeskId } : {}),
      ...(mapped.anydeskId ? { anydeskId: mapped.anydeskId } : {}),
      ...(mapped.customUrl ? { customUrl: mapped.customUrl } : {}),
      ...(mapped.tag ? { tag: mapped.tag } : {}),
    },
  };
}

async function writeDeviceRecord(nickname: string, record: SavedDeviceRecord): Promise<void> {
  await LocalStorage.setItem(devicePrefix + nickname, serializeDeviceValue(record));
}

async function readLocalDevices(): Promise<SavedDevice[]> {
  const items = await LocalStorage.allItems();
  return collectDevices(items as Record<string, unknown>);
}

export async function readDevices(): Promise<SavedDevice[]> {
  if (await farhopBackendReady()) {
    try {
      return mapFarhopDevices(await readFarhopJson("list-devices"));
    } catch {
      // Keep the current LocalStorage list if Farhop is installed but unreadable.
    }
  }
  return readLocalDevices();
}

export async function upsertDevice(input: {
  nickname: string;
  protocol: RemoteProtocol;
  host?: string;
  port?: string | number;
  username?: string;
  rdpFile?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
  pinned?: boolean;
  tag?: string;
  previousNickname?: string;
}): Promise<SavedDevice> {
  const nickname = normalizeNickname(input.nickname);
  if (!nickname) {
    throw new Error("Invalid nickname");
  }

  const previous = normalizeNickname(input.previousNickname);
  const farhop = await farhopBackendReady();
  const farhopExisting = farhop && previous ? await readFarhopDeviceRecord(previous) : undefined;
  const existing = farhop ? farhopExisting?.record : previous ? await readDeviceRecord(previous) : undefined;
  if (input.previousNickname !== undefined && !existing) {
    throw new Error("The original nickname no longer exists. Refresh and try again.");
  }
  if (previous !== nickname) {
    const taken = farhop
      ? Boolean(findFarhopDevice(await listFarhopDevices(), nickname))
      : (await LocalStorage.getItem(devicePrefix + nickname)) !== undefined;
    if (taken) {
      throw new Error("That nickname is already in use. Choose another nickname.");
    }
  }

  const host = input.protocol === "ssh" ? normalizeSshDestination(input.host) : normalizeHost(input.host);
  const port = normalizePort(input.port);
  const username = normalizeUsername(input.username);
  const rdpFile = normalizeRdpFilePath(input.rdpFile);
  const rustdeskId = normalizeRustDeskTarget(input.rustdeskId);
  const anydeskId = normalizeAnyDeskTarget(input.anydeskId);
  const customUrl = normalizeCustomUrl(input.customUrl);
  const tag = input.tag !== undefined ? normalizeTag(input.tag) : existing?.tag;

  const record: SavedDeviceRecord = {
    protocol: input.protocol,
    pinned: input.pinned ?? existing?.pinned ?? false,
    ...(host ? { host } : {}),
    ...(port ? { port } : {}),
    ...(username ? { username } : {}),
    ...(rdpFile ? { rdpFile } : {}),
    ...(rustdeskId ? { rustdeskId } : {}),
    ...(anydeskId ? { anydeskId } : {}),
    ...(customUrl ? { customUrl } : {}),
    ...(tag ? { tag } : {}),
  };

  if (!hasValidPrimaryTarget(record)) {
    throw new Error("Provide a valid host, .rdp file path, RustDesk ID, AnyDesk ID, or URL.");
  }

  if (farhop) {
    await readFarhopJson("upsert-device", JSON.stringify(toFarhopDeviceInput(nickname, record, farhopExisting?.id)));
    return { nickname, ...record };
  }

  await writeDeviceRecord(nickname, record);
  if (previous && previous !== nickname) {
    await LocalStorage.removeItem(devicePrefix + previous);
  }

  return { nickname, ...record };
}

export async function setDevicePinned(nickname: string, pinned: boolean): Promise<void> {
  const key = normalizeNickname(nickname);
  if (!key) return;
  if (await farhopBackendReady()) {
    const existing = await readFarhopDeviceRecord(key);
    if (!existing) return;
    await readFarhopJson("set-pinned", JSON.stringify({ device_id: existing.id, pinned }));
    return;
  }
  const existing = await readDeviceRecord(key);
  if (!existing) return;
  await writeDeviceRecord(key, { ...existing, pinned });
}

export async function removeDevice(nickname: string): Promise<void> {
  const key = normalizeNickname(nickname);
  if (!key) return;
  if (await farhopBackendReady()) {
    const existing = await readFarhopDeviceRecord(key);
    if (!existing) return;
    await readFarhopJson("delete-device", JSON.stringify({ device_id: existing.id }));
    return;
  }
  await LocalStorage.removeItem(devicePrefix + key);
}
