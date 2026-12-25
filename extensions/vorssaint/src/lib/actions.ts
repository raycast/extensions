import { boolValue, stringValue, VorssaintDefaults } from "./defaults";
import { rowUrl } from "./deeplinks";
import { featureTitle, isFeatureAvailable } from "./features";
import { CLEARED_SHORTCUT, parseShortcut, Shortcut } from "./shortcuts";

/** A preference that has to be on for a shortcut to be registered, with Vorssaint's own default. */
interface EnableKey {
  key: string;
  default: boolean;
}

interface ShortcutBinding {
  /** Preference holding the combination the user recorded. */
  key: string;
  /** Vorssaint's built-in combination, used while the user has not recorded one. */
  default: string;
  enableKeys: EnableKey[];
  /** Whether Vorssaint lets the user remove this shortcut altogether. */
  clearable?: boolean;
}

export interface VorssaintAction {
  id: string;
  title: string;
  /** The hub feature the tool belongs to. */
  feature: string;
  /** Stable Command Bar row identifier, for `vorssaint://run/<id>`. */
  rowId?: string;
  shortcut?: ShortcutBinding;
}

const HYPER = "control+option+command";
const on = (key: string): EnableKey => ({ key, default: true });
const off = (key: string): EnableKey => ({ key, default: false });

export const KEEP_AWAKE_ACTION: VorssaintAction = {
  id: "keepAwake",
  title: "Toggle Keep Awake",
  feature: "keepAwake",
  rowId: "action.keepAwake",
  shortcut: {
    key: "keepAwakeShortcut",
    default: `${HYPER}:40`,
    enableKeys: [on("hotkeyEnabled")],
    clearable: true,
  },
};

const keepAwakeFor = (minutes: number, label: string): VorssaintAction => ({
  id: `keepAwake.${minutes}`,
  title: `Keep Awake for ${label}`,
  feature: "keepAwake",
  rowId: `action.keepAwake.${minutes}`,
});

/** The tools the extension can start, in the order the list shows them. */
export const ACTIONS: VorssaintAction[] = [
  KEEP_AWAKE_ACTION,
  keepAwakeFor(15, "15 Minutes"),
  keepAwakeFor(30, "30 Minutes"),
  keepAwakeFor(60, "1 Hour"),
  keepAwakeFor(120, "2 Hours"),
  keepAwakeFor(240, "4 Hours"),
  keepAwakeFor(480, "8 Hours"),
  {
    id: "clipboard",
    title: "Open Clipboard History",
    feature: "clipboardHistory",
    rowId: "action.clipboardWindow",
    shortcut: {
      key: "clipboardHistoryShortcut",
      default: `${HYPER}:9`,
      enableKeys: [
        off("clipboardHistoryEnabled"),
        on("clipboardHistoryShortcutEnabled"),
      ],
    },
  },
  {
    id: "pastePlain",
    title: "Paste as Plain Text",
    feature: "pastePlain",
    rowId: "action.pastePlain",
    shortcut: {
      key: "pastePlainShortcut",
      default: "option+shift+command:9",
      enableKeys: [off("pastePlainEnabled")],
    },
  },
  {
    id: "colorPicker",
    title: "Pick Color",
    feature: "colorPicker",
    rowId: "action.colorPicker",
    shortcut: {
      key: "colorPickerShortcut",
      default: `${HYPER}:8`,
      enableKeys: [off("colorPickerShortcutEnabled")],
    },
  },
  {
    id: "screenOCR",
    title: "Copy Text from Screen",
    feature: "screenOCR",
    rowId: "action.screenOCR",
    shortcut: {
      key: "screenOCRShortcut",
      default: `${HYPER}:17`,
      enableKeys: [off("screenOCRShortcutEnabled")],
    },
  },
  {
    id: "screenQR",
    title: "Scan QR Code",
    feature: "screenOCR",
    rowId: "action.screenQR",
    shortcut: {
      key: "screenQRShortcut",
      default: `${HYPER}:11`,
      enableKeys: [off("screenQRShortcutEnabled")],
    },
  },
  {
    id: "screenshot",
    title: "Take Screenshot",
    feature: "screenshot",
    rowId: "action.screenshot",
    shortcut: {
      key: "screenshotShortcut",
      default: `${HYPER}:21`,
      enableKeys: [off("screenshotShortcutEnabled")],
    },
  },
  {
    id: "screenshotFullScreen",
    title: "Capture Full Screen",
    feature: "screenshot",
    shortcut: {
      key: "screenshotFullScreenShortcut",
      default: `${HYPER}:20`,
      enableKeys: [off("screenshotFullScreenShortcutEnabled")],
    },
  },
  {
    id: "screenshotScrolling",
    title: "Take Scrolling Screenshot",
    feature: "screenshot",
    rowId: "action.scrollingScreenshot",
    shortcut: {
      key: "screenshotScrollingShortcut",
      default: "control+option+shift+command:21",
      enableKeys: [off("screenshotScrollingShortcutEnabled")],
    },
  },
  {
    id: "screenshotLastCapture",
    title: "Edit Last Capture",
    feature: "screenshot",
    shortcut: {
      key: "screenshotLastCaptureShortcut",
      default: `${HYPER}:14`,
      enableKeys: [off("screenshotLastCaptureShortcutEnabled")],
    },
  },
  {
    id: "recentCaptures",
    title: "Open Recent Captures",
    feature: "screenshot",
    rowId: "action.recentCaptures",
    shortcut: {
      key: "recentCapturesShortcut",
      default: `${HYPER}:4`,
      enableKeys: [off("recentCapturesShortcutEnabled")],
    },
  },
  {
    id: "screenRecorder",
    title: "Record Screen",
    feature: "screenRecorder",
    rowId: "action.screenRecorder",
    shortcut: {
      key: "recorderShortcut",
      default: `${HYPER}:23`,
      enableKeys: [off("recorderShortcutEnabled")],
    },
  },
  {
    id: "cameraPreview",
    title: "Open Camera Preview",
    feature: "cameraPreview",
    rowId: "action.cameraPreview",
    shortcut: {
      key: "cameraPreviewShortcut",
      default: `${HYPER}:13`,
      enableKeys: [off("cameraPreviewShortcutEnabled")],
    },
  },
  {
    id: "micMute",
    title: "Toggle Microphone Mute",
    feature: "micMute",
    rowId: "action.micMute",
    shortcut: {
      key: "micMuteShortcut",
      default: `${HYPER}:46`,
      enableKeys: [off("micMuteShortcutEnabled")],
    },
  },
  {
    id: "soundOutputSwitcher",
    title: "Switch Sound Output",
    feature: "soundOutputSwitcher",
    shortcut: {
      key: "soundOutputSwitcherShortcut",
      default: `${HYPER}:1`,
      enableKeys: [off("soundOutputSwitcherEnabled")],
    },
  },
  {
    id: "scratchpad",
    title: "Open Scratchpad",
    feature: "scratchpad",
    rowId: "action.scratchpad",
    shortcut: {
      key: "scratchpadShortcut",
      default: `${HYPER}:45`,
      enableKeys: [off("scratchpadShortcutEnabled")],
    },
  },
  {
    id: "shelf",
    title: "Open Shelf",
    feature: "shelf",
    rowId: "action.shelf",
    shortcut: {
      key: "shelfShortcut",
      default: `${HYPER}:2`,
      enableKeys: [off("shelfEnabled"), on("shelfShortcutEnabled")],
    },
  },
  {
    id: "snippetLibrary",
    title: "Open Snippet Library",
    feature: "textSnippets",
    rowId: "action.snippetLibrary",
    shortcut: {
      key: "snippetLibraryShortcut",
      default: `${HYPER}:37`,
      enableKeys: [off("snippetLibraryEnabled")],
      clearable: true,
    },
  },
  {
    id: "commandBar",
    title: "Open Command Bar",
    feature: "commandBar",
    shortcut: {
      key: "commandBarShortcut",
      default: "option:49",
      enableKeys: [off("commandBarShortcutEnabled")],
    },
  },
  {
    id: "quickLauncher",
    title: "Open Quick Launcher",
    feature: "quickLauncher",
    rowId: "action.quickLauncher",
    shortcut: {
      key: "quickLauncherShortcut",
      default: "control+command:9",
      enableKeys: [on("quickLauncherShortcutEnabled")],
    },
  },
  {
    id: "notch",
    title: "Open Dynamic Island",
    feature: "notch",
    shortcut: {
      key: "notchShortcut",
      default: `${HYPER}:34`,
      enableKeys: [off("notchEnabled"), off("notchShortcutEnabled")],
    },
  },
  {
    id: "cleaningMode",
    title: "Start Cleaning Mode",
    feature: "cleaningMode",
    rowId: "action.cleaningMode",
  },
];

export type UnavailableReason =
  | "feature-off"
  | "shortcut-off"
  | "shortcut-cleared"
  | "needs-links"
  | "command-bar-off";

export type ActionPlan =
  | { channel: "link"; url: string }
  | { channel: "shortcut"; shortcut: Shortcut }
  | { channel: "unavailable"; reason: UnavailableReason; hint: string };

export interface ActionEnvironment {
  defaults: VorssaintDefaults;
  /** Whether the installed app registers `vorssaint://`. */
  deepLinks: boolean;
}

function unavailable(reason: UnavailableReason, hint: string): ActionPlan {
  return { channel: "unavailable", reason, hint };
}

/**
 * Decides how an action can run right now. A link is preferred: it needs no
 * shortcut and no Accessibility permission. Vorssaint only answers links while
 * its Command Bar is installed, so without it the action falls back to the
 * shortcut the app has registered, and without that it is reported as
 * unavailable with the step that would make it work.
 */
export function planAction(
  action: VorssaintAction,
  { defaults, deepLinks }: ActionEnvironment,
): ActionPlan {
  if (!isFeatureAvailable(defaults, action.feature)) {
    return unavailable(
      "feature-off",
      `Install ${featureTitle(action.feature)} in Vorssaint's Features hub.`,
    );
  }

  const linksWork = deepLinks && isFeatureAvailable(defaults, "commandBar");
  if (linksWork && action.rowId) {
    return { channel: "link", url: rowUrl(action.rowId) };
  }

  const binding = action.shortcut;
  if (!binding) {
    return deepLinks
      ? unavailable(
          "command-bar-off",
          "Install the Command Bar in Vorssaint's Features hub so links can run.",
        )
      : unavailable(
          "needs-links",
          "This action has no shortcut. It needs a Vorssaint version that supports vorssaint:// links.",
        );
  }

  const disabled = binding.enableKeys.find(
    ({ key, default: fallback }) => !(boolValue(defaults, key) ?? fallback),
  );
  if (disabled) {
    return unavailable(
      "shortcut-off",
      "Turn on this tool and its shortcut in Vorssaint's settings.",
    );
  }

  const stored = stringValue(defaults, binding.key);
  if (binding.clearable && stored === CLEARED_SHORTCUT) {
    return unavailable(
      "shortcut-cleared",
      "Record a shortcut for this tool in Vorssaint's settings.",
    );
  }

  const shortcut = parseShortcut(stored) ?? parseShortcut(binding.default);
  if (!shortcut) {
    return unavailable(
      "shortcut-cleared",
      "Record a shortcut for this tool in Vorssaint's settings.",
    );
  }
  return { channel: "shortcut", shortcut };
}
