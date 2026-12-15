import { getPreferenceValues } from "@raycast/api";
import { AngleMode, Settings } from "../engine";

export * from "./context";

export function getSettings(angle?: AngleMode): Settings {
  const p = getPreferenceValues<Preferences>();
  return {
    mode: p.calcMode ?? "auto",
    angle: angle ?? p.angleMode ?? "rad",
    digits: Number(p.digits ?? 6),
    nspireAscii: !!p.nspireAscii,
  };
}
