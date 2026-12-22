import { existsSync } from "node:fs";
import { join } from "node:path";

const tones =
  "/System/Library/PrivateFrameworks/ToneLibrary.framework/Versions/A/Resources/Ringtones";
const files = new Map([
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
export const SOUNDS = [
  ...files.keys(),
  "Hero",
  "Glass",
  "Submarine",
  "Ping",
  "Funk",
  "Sosumi",
];

export function resolveSoundPath(soundName: string): string {
  const file = files.get(soundName);
  if (file && existsSync(join(tones, file))) return join(tones, file);
  if (soundName && !/[/\0]/.test(soundName)) {
    const legacy = join("/System/Library/Sounds", soundName + ".aiff");
    if (existsSync(legacy)) return legacy;
  }
  return "/System/Library/Sounds/Hero.aiff";
}
