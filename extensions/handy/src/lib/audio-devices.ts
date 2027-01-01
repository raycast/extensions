import { execa } from "execa";

export interface InputDevice {
  name: string;
  isSystemDefault: boolean;
}

interface AudioItem {
  _name?: string;
  coreaudio_device_input?: number;
  coreaudio_default_audio_input_device?: string;
}

/** Parse `system_profiler SPAudioDataType -json` output into input devices. */
export function parseInputDevices(json: string): InputDevice[] {
  const data = JSON.parse(json) as {
    SPAudioDataType?: { _items?: AudioItem[] }[];
  };
  const seen = new Set<string>();
  const devices: InputDevice[] = [];
  for (const group of data.SPAudioDataType ?? []) {
    for (const item of group._items ?? []) {
      if (!item._name || !item.coreaudio_device_input) continue;
      if (seen.has(item._name)) continue;
      seen.add(item._name);
      devices.push({
        name: item._name,
        isSystemDefault:
          item.coreaudio_default_audio_input_device === "spaudio_yes",
      });
    }
  }
  return devices;
}

/** List the audio input devices currently available on this Mac. */
export async function listInputDevices(): Promise<InputDevice[]> {
  const { stdout } = await execa("system_profiler", [
    "SPAudioDataType",
    "-json",
  ]);
  return parseInputDevices(stdout);
}
