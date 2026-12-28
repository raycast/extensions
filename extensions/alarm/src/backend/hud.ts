import * as swiftHud from "swift:../../swift/AlarmHUD";
import type { ShowHUD } from "./ring";
import { showWindowsAlarmHUD } from "./windows-hud";

export function createPlatformAlarmHUD(
  platform: NodeJS.Platform,
  winHud: ShowHUD,
  macModule: { showAlarmHUD?: ShowHUD },
): ShowHUD {
  return async (payloadJson: string) => {
    if (platform === "win32") {
      return winHud(payloadJson);
    }
    const fn = macModule.showAlarmHUD;
    if (!fn) {
      throw new Error("Swift AlarmHUD is unavailable on this platform");
    }
    return fn(payloadJson);
  };
}

export const showPlatformAlarmHUD: ShowHUD = createPlatformAlarmHUD(
  process.platform,
  showWindowsAlarmHUD,
  swiftHud as { showAlarmHUD?: ShowHUD },
);
