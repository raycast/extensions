import { boolValue, VorssaintDefaults } from "./defaults";

export const FEATURE_KEY_PREFIX = "featureAvailable.";

export type FeatureGroupId =
  | "windowsDock"
  | "mouseKeyboard"
  | "clipboardFiles"
  | "sound"
  | "energyDisplay"
  | "tools"
  | "dynamicIsland"
  | "monitor"
  | "other";

/** Groups in the order of Vorssaint's Features hub. */
export const FEATURE_GROUPS: { id: FeatureGroupId; title: string }[] = [
  { id: "windowsDock", title: "Windows and Dock" },
  { id: "mouseKeyboard", title: "Mouse and Keyboard" },
  { id: "clipboardFiles", title: "Clipboard and Files" },
  { id: "sound", title: "Sound" },
  { id: "energyDisplay", title: "Energy and Display" },
  { id: "tools", title: "Tools" },
  { id: "dynamicIsland", title: "Dynamic Island" },
  { id: "monitor", title: "System Monitor" },
  { id: "other", title: "Other" },
];

const GROUP_MEMBERS: Record<Exclude<FeatureGroupId, "other">, string[]> = {
  windowsDock: [
    "switcher",
    "dockPreview",
    "dockClick",
    "windowMaximizer",
    "windowLayout",
    "autoQuit",
    "spacesOrder",
  ],
  mouseKeyboard: [
    "scrollInverter",
    "scrollHorizontal",
    "scrollZoom",
    "focusFollowsMouse",
    "smoothScroll",
    "linearScroll",
    "scrollSpeed",
    "mouseAcceleration",
    "mouseNavigation",
    "mouseButtonShortcuts",
    "middleClick",
    "mouseClickDebounce",
    "keyboardDebounce",
    "textSnippets",
    "superKey",
    "quitWindowProtection",
  ],
  clipboardFiles: [
    "clipboardHistory",
    "pastePlain",
    "finderCutPaste",
    "finderRename",
    "finderNewFile",
    "shelf",
    "urlCleaner",
    "diskImageInstaller",
  ],
  sound: [
    "mixer",
    "soundOutputSwitcher",
    "audioPriority",
    "micMute",
    "musicBlock",
  ],
  energyDisplay: [
    "keepAwake",
    "brightness",
    "extraBrightness",
    "bluetoothSleep",
  ],
  tools: [
    "quickLauncher",
    "quickToggles",
    "quitApps",
    "colorPicker",
    "screenOCR",
    "cleaningMode",
    "mediaTools",
    "cleaner",
    "uninstaller",
    "homebrew",
    "appUpdates",
    "screenshot",
    "cameraPreview",
    "radialMenu",
    "scratchpad",
    "commandBar",
    "screenRecorder",
    "wallpaper",
    "killProcess",
    "portManager",
  ],
  dynamicIsland: [
    "notch",
    "notchCalendar",
    "notchNotifications",
    "notchGestures",
    "notchTimer",
    "notchAccessories",
    "notchLyrics",
    "notchQueue",
    "notchLiveEqualizer",
    "notchDownloads",
    "notchAgents",
    "notchWatch",
    "notchMascot",
  ],
  monitor: [
    "monitorCPU",
    "monitorGPU",
    "monitorMemory",
    "monitorNetwork",
    "monitorDisk",
    "monitorPower",
    "connectedDevices",
    "fanControl",
  ],
};

/** Names that a plain split of the identifier would get wrong. */
const TITLE_OVERRIDES: Record<string, string> = {
  switcher: "App Switcher",
  mixer: "Volume Mixer",
  micMute: "Microphone Mute",
  screenOCR: "Screen Text Recognition",
  urlCleaner: "URL Cleaner",
  finderCutPaste: "Finder Cut and Paste",
  quitWindowProtection: "Quit Protection",
  notch: "Dynamic Island",
  monitorCPU: "CPU Monitor",
  monitorGPU: "GPU Monitor",
  monitorMemory: "Memory Monitor",
  monitorNetwork: "Network Monitor",
  monitorDisk: "Disk Monitor",
  monitorPower: "Power Monitor",
};

const GROUP_OF = new Map<string, FeatureGroupId>();
const POSITION_OF = new Map<string, number>();
for (const [group, members] of Object.entries(GROUP_MEMBERS)) {
  for (const id of members) {
    GROUP_OF.set(id, group as FeatureGroupId);
    POSITION_OF.set(id, POSITION_OF.size);
  }
}

export interface Feature {
  /** The identifier Vorssaint stores, such as `keepAwake`. */
  id: string;
  title: string;
  group: FeatureGroupId;
  available: boolean;
}

/** `notchLiveEqualizer` becomes `Island Live Equalizer`, `dockPreview` becomes `Dock Preview`. */
export function featureTitle(id: string): string {
  const override = TITLE_OVERRIDES[id];
  if (override) return override;
  const words = id
    .replace(/^notch(?=[A-Z])/, "island")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(" ");
  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Every feature the preferences mention, in hub order. A feature this version
 * does not know still appears, under "Other", so a newer app loses nothing.
 */
export function listFeatures(defaults: VorssaintDefaults): Feature[] {
  const features: Feature[] = [];
  for (const key of Object.keys(defaults)) {
    if (!key.startsWith(FEATURE_KEY_PREFIX)) continue;
    const available = boolValue(defaults, key);
    if (available === undefined) continue;
    const id = key.slice(FEATURE_KEY_PREFIX.length);
    if (!id) continue;
    features.push({
      id,
      title: featureTitle(id),
      group: GROUP_OF.get(id) ?? "other",
      available,
    });
  }
  const position = (feature: Feature) =>
    POSITION_OF.get(feature.id) ?? Number.MAX_SAFE_INTEGER;
  return features.sort(
    (a, b) => position(a) - position(b) || a.title.localeCompare(b.title),
  );
}

/** Whether a feature is installed in the hub. Vorssaint treats a missing key as off. */
export function isFeatureAvailable(
  defaults: VorssaintDefaults,
  id: string,
): boolean {
  return boolValue(defaults, FEATURE_KEY_PREFIX + id) === true;
}
