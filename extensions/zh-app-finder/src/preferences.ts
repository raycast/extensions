import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { hash } from "./privacy";
import { defaults, NativeSettings, Options } from "./settings";

export const lastScan = "last-scan";
const cutoffKey = "recognition-cutoff";

export async function preferences(): Promise<Options> {
  const native = getPreferenceValues<NativeSettings>();
  const recognition = native.recognition ?? defaults.recognition;
  const raw = native.updateMinutes?.trim() ?? "";
  const minutes =
    /^\d+$/.test(raw) && Number(raw) >= 1 && Number(raw) <= 1440
      ? Number(raw)
      : defaults.minutes;
  const automatic = native.automaticUpdates ?? defaults.automatic;
  const options: Options = { recognition, automatic, minutes };
  if (recognition === "custom") {
    options.endpoint = native.endpoint?.trim();
    options.apiKey = native.apiKey?.trim();
  }
  if (recognition === "custom" || recognition === "ollama")
    options.model = native.model?.trim();

  // Store only a destination fingerprint and a timestamp. The API key
  // stays in Raycast's password preference.
  const cutoff = await LocalStorage.getItem<string>(cutoffKey);
  if (automatic && native.recognizeNew && recognition !== "offline") {
    const id = hash(
      JSON.stringify([recognition, options.endpoint, options.model]),
    );
    const [previous, timestamp] = cutoff?.split(":") ?? [];
    const since = Number(timestamp);
    if (
      previous === id &&
      Number.isSafeInteger(since) &&
      since > 0 &&
      since <= Date.now()
    ) {
      options.autoSince = since;
    } else {
      options.autoSince = Date.now();
      await LocalStorage.setItem(cutoffKey, id + ":" + options.autoSince);
    }
  } else if (cutoff) await LocalStorage.removeItem(cutoffKey);
  return options;
}
