import {
  type AudioDevice,
  type IOType,
  getAllVolumeInfo,
  getDefaultInputDevice,
  getDefaultOutputDevice,
} from "./audio-device";

export type CurrentDevice = { device: AudioDevice; volume?: number; muted?: boolean };

export type CurrentDevices = { input?: CurrentDevice; output?: CurrentDevice };

async function getCurrent(ioType: IOType): Promise<CurrentDevice | undefined> {
  const [device, volumes] = await Promise.all([
    ioType === "input" ? getDefaultInputDevice() : getDefaultOutputDevice(),
    // Volume is extra detail: a device whose volume can't be read still shows.
    getAllVolumeInfo(ioType).catch(() => ({}) as Awaited<ReturnType<typeof getAllVolumeInfo>>),
  ]);
  const info = volumes[device.id] ?? volumes[device.uid];
  return { device, volume: info?.volume, muted: info?.muted };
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
