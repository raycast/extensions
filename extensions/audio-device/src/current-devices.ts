import {
  type AudioDevice,
  type IOType,
  getAllVolumeInfo,
  getDefaultInputDevice,
  getDefaultOutputDevice,
  getInputDeviceVolume,
  getOutputDeviceVolume,
  isMacOS,
} from "./audio-device";

export type CurrentDevice = { device: AudioDevice; volume?: number; muted?: boolean };

export type CurrentDevices = { input?: CurrentDevice; output?: CurrentDevice };

// macOS reads every device's volume and mute state in one call. Windows reads one device per call, so it asks
// only for the default device's volume.
async function getVolume(ioType: IOType, device: AudioDevice): Promise<Omit<CurrentDevice, "device">> {
  if (isMacOS) {
    const info = (await getAllVolumeInfo(ioType))[device.id];
    return { volume: info?.volume, muted: info?.muted };
  }
  const volume = await (ioType === "input" ? getInputDeviceVolume : getOutputDeviceVolume)(device.id);
  return { volume };
}

async function getCurrent(ioType: IOType): Promise<CurrentDevice> {
  const device = await (ioType === "input" ? getDefaultInputDevice() : getDefaultOutputDevice());
  // Volume is extra detail: a device whose volume can't be read still shows.
  const volume = await getVolume(ioType, device).catch(() => ({}));
  return { device, ...volume };
}

// A Mac mini without a microphone has no default input, so one missing side still shows the other.
// Only when neither side can be read is it an error worth showing.
export async function getCurrentDevices(): Promise<CurrentDevices> {
  const [input, output] = await Promise.allSettled([getCurrent("input"), getCurrent("output")]);
  if (input.status === "rejected" && output.status === "rejected") {
    throw output.reason;
  }
  return {
    input: input.status === "fulfilled" ? input.value : undefined,
    output: output.status === "fulfilled" ? output.value : undefined,
  };
}
