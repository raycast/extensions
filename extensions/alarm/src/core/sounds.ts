import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";

const DEFAULT_MAC_TONES_DIR =
  "/System/Library/PrivateFrameworks/ToneLibrary.framework/Versions/A/Resources/Ringtones";
const DEFAULT_MAC_SOUNDS_DIR = "/System/Library/Sounds";

const macFiles = new Map([
  ["Radar", "Radar.m4r"],
  ["Radial", "Radial-EncoreInfinitum.m4r"],
  ["Alarm", "Alarm.m4r"],
  ["Beacon", "Beacon.m4r"],
  ["Reflection", "Reflection-EncoreInfinitum.m4r"],
  ["Daybreak", "Daybreak-EncoreInfinitum.m4r"],
  ["Signal", "Signal.m4r"],
  ["Chimes", "Chimes.m4r"],
  ["Bell Tower", "Bell Tower.m4r"],
  ["Apex", "Apex.m4r"],
  ["Circuit", "Circuit.m4r"],
  ["Uplift", "Uplift.m4r"],
]);

const winFiles = new Map([
  ["Radar", "Alarm01.wav"],
  ["Radial", "Alarm02.wav"],
  ["Alarm", "Alarm03.wav"],
  ["Beacon", "Alarm04.wav"],
  ["Reflection", "Alarm05.wav"],
  ["Daybreak", "Alarm06.wav"],
  ["Signal", "Alarm07.wav"],
  ["Chimes", "chimes.wav"],
  ["Bell Tower", "Ring01.wav"],
  ["Apex", "Alarm08.wav"],
  ["Circuit", "Alarm09.wav"],
  ["Uplift", "Alarm10.wav"],
  ["Hero", "Ring02.wav"],
  ["Glass", "ding.wav"],
  ["Submarine", "Ring03.wav"],
  ["Ping", "notify.wav"],
  ["Funk", "chord.wav"],
  ["Sosumi", "Ring04.wav"],
]);

export const SOUNDS = [
  ...macFiles.keys(),
  "Hero",
  "Glass",
  "Submarine",
  "Ping",
  "Funk",
  "Sosumi",
];

export type SoundResolveOptions = {
  platform?: NodeJS.Platform;
  winDir?: string;
  macTonesDir?: string;
  macSoundsDir?: string;
};

export function resolveSoundPath(
  soundName: string,
  options: SoundResolveOptions = {},
): string {
  const platform = options.platform ?? process.platform;
  if (platform === "win32") {
    const winDir = options.winDir ?? process.env.WINDIR ?? "C:\\Windows";
    const mediaDir = win32.join(winDir, "Media");
    const mapped = winFiles.get(soundName);
    if (mapped && existsSync(win32.join(mediaDir, mapped))) {
      return win32.join(mediaDir, mapped);
    }
    if (soundName && !/[/\\\0:]/.test(soundName)) {
      const candidate = win32.join(
        mediaDir,
        soundName.endsWith(".wav") ? soundName : soundName + ".wav",
      );
      if (existsSync(candidate)) return candidate;
    }
    return win32.join(mediaDir, "Alarm01.wav");
  }

  const tonesDir = (options.macTonesDir ?? DEFAULT_MAC_TONES_DIR).replaceAll(
    "\\",
    "/",
  );
  const soundsDir = (options.macSoundsDir ?? DEFAULT_MAC_SOUNDS_DIR).replaceAll(
    "\\",
    "/",
  );
  const file = macFiles.get(soundName);
  if (file && existsSync(posix.join(tonesDir, file)))
    return posix.join(tonesDir, file);
  if (soundName && !/[/\\\0]/.test(soundName)) {
    const legacy = posix.join(soundsDir, soundName + ".aiff");
    if (existsSync(legacy)) return legacy;
  }
  return posix.join(soundsDir, "Hero.aiff");
}
