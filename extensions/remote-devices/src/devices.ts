import { LocalStorage } from "@raycast/api";
import {
  collectDevices,
  devicePrefix,
  hasValidPrimaryTarget,
  parseDeviceValue,
  serializeDeviceValue,
  normalizeNickname,
  normalizeRdpFilePath,
  normalizeTag,
  SavedDevice,
  SavedDeviceRecord,
} from "./devices-logic";
import { ensureFarhopBackend, isFarhopEnabled } from "./farhop-backend";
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

async function listFarhopDevices(): Promise<FarhopDevice[]> {
  const devices = await readFarhopJson<unknown>("list-devices");
  if (!Array.isArray(devices)) throw new Error("Farhop returned an invalid device list.");
  return devices as FarhopDevice[];
}

function findSavedDevice(devices: FarhopDevice[], nickname: string, id?: string): FarhopDevice | undefined {
  if (id)
    return devices.find(
      (device) => device && device.saved !== false && device.hidden !== true && farhopDeviceId(device) === id,
    );
  const match = findFarhopDevice(devices, nickname);
  return match?.hidden !== true ? match : undefined;
}

async function readLocalDevice(nickname: string): Promise<SavedDeviceRecord | undefined> {
  return parseDeviceValue(await LocalStorage.getItem(devicePrefix + nickname));
}

async function writeLocalDevice(nickname: string, record: SavedDeviceRecord): Promise<void> {
  await LocalStorage.setItem(devicePrefix + nickname, serializeDeviceValue(record));
}

function useFarhopForDevice(id?: string): boolean {
  const enabled = isFarhopEnabled();
  if (id && !enabled) throw new Error("The connection backend changed. Refresh the device list and try again.");
  return enabled;
}

export async function readDevices(): Promise<SavedDevice[]> {
  if (!isFarhopEnabled()) return collectDevices((await LocalStorage.allItems()) ?? {});
  await ensureFarhopBackend();
  return mapFarhopDevices(await listFarhopDevices());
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
  previousFarhopId?: string;
}): Promise<SavedDevice> {
  const nickname = normalizeNickname(input.nickname);
  if (!nickname) {
    throw new Error("Invalid nickname");
  }

  const previous = normalizeNickname(input.previousNickname);
  const farhop = useFarhopForDevice(input.previousFarhopId);
  let previousDevice: FarhopDevice | undefined;
  let existing: SavedDeviceRecord | undefined;
  let taken: boolean;

  if (farhop) {
    await ensureFarhopBackend();
    const devices = await listFarhopDevices();
    if (previous || input.previousFarhopId) {
      previousDevice = findSavedDevice(devices, previous ?? "", input.previousFarhopId);
    }
    existing = previousDevice ? mapFarhopDevices([previousDevice])[0] : undefined;
    taken = devices.some(
      (device) =>
        device &&
        device !== previousDevice &&
        device.saved !== false &&
        typeof device.nickname === "string" &&
        normalizeNickname(device.nickname) === nickname,
    );
  } else {
    existing = previous ? await readLocalDevice(previous) : undefined;
    taken = previous !== nickname && (await LocalStorage.getItem(devicePrefix + nickname)) !== undefined;
  }
  if ((input.previousNickname !== undefined || input.previousFarhopId !== undefined) && !existing) {
    throw new Error("The original device no longer exists. Refresh and try again.");
  }
  if (taken) throw new Error("That nickname is already in use. Choose another nickname.");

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
    const id = previousDevice ? farhopDeviceId(previousDevice) : undefined;
    if (previousDevice && !id) throw new Error("Farhop returned a device without an ID.");
    await readFarhopJson("upsert-device", JSON.stringify(toFarhopDeviceInput(nickname, record, id, previousDevice)));
  } else {
    await writeLocalDevice(nickname, record);
    if (previous && previous !== nickname) await LocalStorage.removeItem(devicePrefix + previous);
  }
  return { nickname, ...record };
}

export async function setDevicePinned(nickname: string, pinned: boolean, farhopId?: string): Promise<void> {
  const key = normalizeNickname(nickname);
  if (!key && !farhopId) return;
  if (!useFarhopForDevice(farhopId)) {
    if (!key) return;
    const existing = await readLocalDevice(key);
    if (existing) await writeLocalDevice(key, { ...existing, pinned });
    return;
  }
  await ensureFarhopBackend();
  const existing = findSavedDevice(await listFarhopDevices(), key ?? "", farhopId);
  if (farhopId && !existing) throw new Error("The original device no longer exists. Refresh and try again.");
  const id = existing && farhopDeviceId(existing);
  if (id) await readFarhopJson("set-pinned", JSON.stringify({ device_id: id, pinned }));
}

export async function removeDevice(nickname: string, farhopId?: string): Promise<void> {
  const key = normalizeNickname(nickname);
  if (!key && !farhopId) return;
  if (!useFarhopForDevice(farhopId)) {
    if (!key) return;
    await LocalStorage.removeItem(devicePrefix + key);
    return;
  }
  await ensureFarhopBackend();
  const existing = findSavedDevice(await listFarhopDevices(), key ?? "", farhopId);
  if (farhopId && !existing) throw new Error("The original device no longer exists. Refresh and try again.");
  const id = existing && farhopDeviceId(existing);
  if (id) await readFarhopJson("delete-device", JSON.stringify({ device_id: id }));
}
