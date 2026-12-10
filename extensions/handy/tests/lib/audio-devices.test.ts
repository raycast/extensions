import { describe, expect, it } from "vitest";
import { parseInputDevices } from "../../src/lib/audio-devices";

describe("parseInputDevices", () => {
  it("keeps only input devices and flags the system default", () => {
    const json = JSON.stringify({
      SPAudioDataType: [
        {
          _items: [
            {
              _name: "Headset Mic",
              coreaudio_device_input: 1,
              coreaudio_default_audio_input_device: "spaudio_yes",
            },
            { _name: "Webcam Mic", coreaudio_device_input: 1 },
            { _name: "Speakers", coreaudio_device_output: 2 },
            { _name: "Webcam Mic", coreaudio_device_input: 1 },
          ],
        },
      ],
    });
    expect(parseInputDevices(json)).toEqual([
      { name: "Headset Mic", isSystemDefault: true },
      { name: "Webcam Mic", isSystemDefault: false },
    ]);
  });

  it("returns an empty list when no audio data is present", () => {
    expect(parseInputDevices("{}")).toEqual([]);
  });
});
