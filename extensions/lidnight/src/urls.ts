export const DOWNLOAD_URL = "https://lidnight.app/en/?from=raycast";
export const STOP_URL = "lidnight://stop";
export const OPEN_URL = "lidnight://open";

export const APP_TAGLINE = "Lidnight keeps your Mac awake while AI coding agents run and tracks your AI usage limits.";

export type KeepAwakePresetId = "30m" | "1h" | "auto";

export interface KeepAwakePreset {
  id: KeepAwakePresetId;
  title: string;
  subtitle: string;
  url: string;
}

export function buildStartUrl(preset: KeepAwakePresetId): string {
  switch (preset) {
    case "30m":
      return "lidnight://start?mode=timer&minutes=30";
    case "1h":
      return "lidnight://start?mode=timer&minutes=60";
    case "auto":
      return "lidnight://start?mode=auto";
  }
}

export const KEEP_AWAKE_PRESETS: readonly KeepAwakePreset[] = [
  {
    id: "30m",
    title: "Keep Awake for 30 Minutes",
    subtitle: "Timer mode · restores sleep automatically after 30 min",
    url: buildStartUrl("30m"),
  },
  {
    id: "1h",
    title: "Keep Awake for 1 Hour",
    subtitle: "Timer mode · restores sleep automatically after 60 min",
    url: buildStartUrl("1h"),
  },
  {
    id: "auto",
    title: "Keep Awake Until AI Tasks Finish",
    subtitle: "AI Auto mode · sleeps automatically once agents go quiet",
    url: buildStartUrl("auto"),
  },
];
