import path from "path";
import { execa } from "execa";
import { environment } from "@raycast/api";
import fs from "fs";
import { TransportType, type PlatformAudioAPI, type AudioDevice, type IOType } from "./index";
import { btAddressFromUid, normalizeAddress } from "../utils";

const binaryAsset = path.join(environment.assetsPath, "audio-devices");
const binary = path.join(environment.supportPath, "audio-devices");

// macOS only registers a Bluetooth audio device with CoreAudio once an audio
// profile is connected, so paired BT headphones are invisible to audio-devices
// until selected. The BtAudio Swift package lists them via IOBluetooth; such
// devices get a synthetic "bt:<address>" id resolved to a HAL id on selection.

function needsCopy(source: string, target: string): boolean {
  if (!fs.existsSync(target)) return true;
  try {
    return fs.statSync(source).size !== fs.statSync(target).size;
  } catch {
    return true;
  }
}

async function ensureBinary() {
  if (needsCopy(binaryAsset, binary)) {
    fs.copyFileSync(binaryAsset, binary);
    await execa("chmod", ["+x", binary]);
  }
}

function throwIfStderr({ stderr }: { stderr: string }) {
  if (stderr) {
    throw new Error(stderr);
  }
}

function parseStdout({ stdout, stderr }: { stderr: string; stdout: string }) {
  throwIfStderr({ stderr });
  return JSON.parse(stdout);
}

// audio-devices prints HAL device IDs as JSON numbers, but the rest of the extension treats
// AudioDevice.id as a string (e.g. `id.startsWith("bt:")`), so convert them when parsing.
function toDevice(device: AudioDevice): AudioDevice {
  return { ...device, id: String(device.id) };
}

function parseDevice(result: { stderr: string; stdout: string }): AudioDevice {
  return toDevice(parseStdout(result));
}

function parseDevices(result: { stderr: string; stdout: string }): AudioDevice[] {
  return (parseStdout(result) as AudioDevice[]).map(toDevice);
}

const BT_ID_PREFIX = "bt:";

// IDs can still arrive as numbers from device lists cached by earlier versions, so don't
// assume a string here.
const isBtId = (deviceId: string) => String(deviceId).startsWith(BT_ID_PREFIX);

type BtDevice = { name: string; address: string; connected: boolean; hasMic: boolean };

async function getBtAudioDevices(): Promise<BtDevice[]> {
  try {
    const { listBluetoothAudioDevices } = await import("swift:../../swift");
    return (await listBluetoothAudioDevices()) as BtDevice[];
  } catch {
    return [];
  }
}

async function mergeBtAudioDevices(devices: AudioDevice[]): Promise<AudioDevice[]> {
  const bt = await getBtAudioDevices();
  const registeredAddresses = new Set(devices.map((device) => btAddressFromUid(device.uid)));
  const phantoms = bt
    .filter((b) => b.connected && !registeredAddresses.has(normalizeAddress(b.address)))
    .map(
      (b): AudioDevice => ({
        name: b.name,
        id: `${BT_ID_PREFIX}${b.address}`,
        uid: `${BT_ID_PREFIX}${b.address}`,
        isInput: b.hasMic,
        isOutput: true,
        transportType: TransportType.Bluetooth,
      }),
    );
  return [...devices, ...phantoms];
}

async function resolveDeviceId(rawDeviceId: string, type: IOType): Promise<string> {
  const deviceId = String(rawDeviceId);
  if (!isBtId(deviceId)) return deviceId;
  await ensureBinary();
  const addr = normalizeAddress(deviceId.slice(BT_ID_PREFIX.length));
  const all = parseDevices(await execa(binary, ["list", "--json"]));
  // Bluetooth devices register as separate ":input" and ":output" HAL objects.
  const existing = all.find((d) => btAddressFromUid(d.uid) === addr && (type === "input" ? d.isInput : d.isOutput));
  if (existing) return existing.id;

  const { connectBluetoothAudioDevice } = await import("swift:../../swift");
  const device = (await connectBluetoothAudioDevice(deviceId.slice(BT_ID_PREFIX.length), type)) as AudioDevice;
  return String(device.id);
}

type DeviceVolume = { id: number; name: string; volume?: number | null; muted?: boolean | null; isDefault: boolean };
type VolumeInfo = { name: string; volume?: number; muted?: boolean; isDefault: boolean };

async function getVolumeInfo(type: IOType): Promise<Record<string, VolumeInfo>> {
  try {
    const { listDeviceVolumes } = await import("swift:../../swift");
    const devices = (await listDeviceVolumes(type)) as DeviceVolume[];
    return Object.fromEntries(
      devices.map(({ id, name, volume, muted, isDefault }) => [
        String(id),
        { name, volume: volume != null ? volume / 100 : undefined, muted: muted ?? undefined, isDefault },
      ]),
    );
  } catch {
    return {};
  }
}

async function setVolume(deviceId: string, type: IOType, volume: number) {
  const id = await resolveDeviceId(deviceId, type);
  const { setDeviceVolume } = await import("swift:../../swift");
  await setDeviceVolume(Number(id), type, Math.round(Math.max(0, Math.min(1, volume)) * 100));
}

async function setMute(deviceId: string, type: IOType, muted: boolean) {
  const id = await resolveDeviceId(deviceId, type);
  const { setDeviceMute } = await import("swift:../../swift");
  await setDeviceMute(Number(id), type, muted);
}

async function toggleMute(deviceId: string, type: IOType): Promise<boolean> {
  const id = await resolveDeviceId(deviceId, type);
  const current = (await getVolumeInfo(type))[id]?.muted;
  if (current == null) throw new Error(`Failed to read the mute state of device ${id}`);
  await setMute(id, type, !current);
  return !current;
}

export const macosAudioAPI: PlatformAudioAPI = {
  async getAllDevices(): Promise<AudioDevice[]> {
    await ensureBinary();
    return mergeBtAudioDevices(parseDevices(await execa(binary, ["list", "--json"])));
  },

  async getInputDevices(): Promise<AudioDevice[]> {
    await ensureBinary();
    const devices = parseDevices(await execa(binary, ["list", "--input", "--json"]));
    return (await mergeBtAudioDevices(devices)).filter((d) => d.isInput);
  },

  async getOutputDevices(): Promise<AudioDevice[]> {
    await ensureBinary();
    const devices = parseDevices(await execa(binary, ["list", "--output", "--json"]));
    return (await mergeBtAudioDevices(devices)).filter((d) => d.isOutput);
  },

  async getDefaultOutputDevice(): Promise<AudioDevice> {
    await ensureBinary();
    return parseDevice(await execa(binary, ["output", "get", "--json"]));
  },

  async getDefaultInputDevice(): Promise<AudioDevice> {
    await ensureBinary();
    return parseDevice(await execa(binary, ["input", "get", "--json"]));
  },

  async getDefaultSystemDevice(): Promise<AudioDevice> {
    await ensureBinary();
    return parseDevice(await execa(binary, ["system", "get", "--json"]));
  },

  async setDefaultOutputDevice(deviceId: string) {
    const id = await resolveDeviceId(deviceId, "output");
    await ensureBinary();
    return throwIfStderr(await execa(binary, ["output", "set", id]));
  },

  async setDefaultInputDevice(deviceId: string) {
    const id = await resolveDeviceId(deviceId, "input");
    await ensureBinary();
    return throwIfStderr(await execa(binary, ["input", "set", id]));
  },

  async setDefaultSystemDevice(deviceId: string) {
    const id = await resolveDeviceId(deviceId, "output");
    await ensureBinary();
    return throwIfStderr(await execa(binary, ["system", "set", id]));
  },

  async getOutputDeviceVolume(deviceId: string) {
    return (await getVolumeInfo("output"))[deviceId]?.volume;
  },

  async setOutputDeviceVolume(deviceId: string, volume: number) {
    await setVolume(deviceId, "output", volume);
  },

  async getOutputDeviceMute(deviceId: string) {
    return (await getVolumeInfo("output"))[deviceId]?.muted;
  },

  async setOutputDeviceMute(deviceId: string, muted: boolean) {
    await setMute(deviceId, "output", muted);
  },

  async toggleOutputDeviceMute(deviceId: string) {
    return toggleMute(deviceId, "output");
  },

  async getInputDeviceVolume(deviceId: string) {
    return (await getVolumeInfo("input"))[deviceId]?.volume;
  },

  async setInputDeviceVolume(deviceId: string, volume: number) {
    await setVolume(deviceId, "input", volume);
  },

  async getInputDeviceMute(deviceId: string) {
    return (await getVolumeInfo("input"))[deviceId]?.muted;
  },

  async setInputDeviceMute(deviceId: string, muted: boolean) {
    await setMute(deviceId, "input", muted);
  },

  async toggleInputDeviceMute(deviceId: string) {
    return toggleMute(deviceId, "input");
  },

  async getAllOutputVolumeInfo() {
    return getVolumeInfo("output");
  },

  async getAllInputVolumeInfo() {
    return getVolumeInfo("input");
  },

  async createAggregateDevice(
    name: string,
    mainDeviceId: string,
    otherDeviceIds?: string[],
    options?: { multiOutput?: boolean },
  ): Promise<AudioDevice> {
    await ensureBinary();
    const ids = await Promise.all([mainDeviceId, ...(otherDeviceIds || [])].map((d) => resolveDeviceId(d, "output")));
    return parseDevice(
      await execa(
        binary,
        ["aggregate", "create", "--json", options?.multiOutput ? "--multi-output" : "", name, ...ids].filter(Boolean),
      ),
    );
  },

  async destroyAggregateDevice(deviceId: string) {
    await ensureBinary();
    return throwIfStderr(await execa(binary, ["aggregate", "destroy", deviceId]));
  },
};
