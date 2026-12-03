// Lightweight runtime stub for `@raycast/api` used by vitest so UI modules
// that import Icon constants can be exercised in tests without the native module.
// Type-only imports (e.g. `type Image`) are erased at runtime; the namespace
// below only needs to exist for value imports.

export type ImageLike = string | { source?: string; fileIcon?: string };

// The Raycast API exposes Image.ImageLike as a namespace type. Keep this
// runtime stub structurally compatible without changing production code.
// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace Image {
  export type ImageLike = string | { source?: string; fileIcon?: string };
}

export const Icon = {
  AppWindow: "app-window",
  AppWindowList: "app-window-list",
  BarChart: "bar-chart",
  Bookmark: "bookmark",
  Brush: "brush",
  Calendar: "calendar",
  Camera: "camera",
  Chip: "chip",
  Clock: "clock",
  Cloud: "cloud",
  Code: "code",
  CommandSymbol: "command-symbol",
  ComputerChip: "computer-chip",
  Desktop: "desktop",
  Document: "document",
  Download: "download",
  Envelope: "envelope",
  Finder: "finder",
  Folder: "folder",
  Globe: "globe",
  Hammer: "hammer",
  Image: "image",
  Info: "info",
  Key: "key",
  Link: "link",
  List: "list",
  Map: "map",
  Music: "music",
  Network: "network",
  Person: "person",
  Play: "play",
  Plug: "plug",
  QuestionMark: "question-mark",
  Rocket: "rocket",
  Shield: "shield",
  SpeechBubble: "speech-bubble",
  Star: "star",
  StarDisabled: "star-disabled",
  Stars: "stars",
  Store: "store",
  Terminal: "terminal",
  TextDocument: "text-document",
  Upload: "upload",
  Video: "video",
  Wifi: "wifi",
  WrenchScrewdriver: "wrench-screwdriver",
} as const;

export const Action = {};
export const ActionPanel = {};
export const Alert = {};
export const Clipboard = {};
export const Form = {};
export const Keyboard = {};
export const List = {};
export const showInFinder = () => Promise.resolve();
export const confirmAlert = () => Promise.resolve(true);
export const open = () => Promise.resolve();
export const showToast = () => Promise.resolve();
export const environment = { raycastVersion: "2.15.0", extensionName: "command-hub" };

const localStorageValues = new Map<string, string | number | boolean>();
let localStorageFailure: Error | undefined;
export const LocalStorage = {
  async getItem<T>(key: string): Promise<T | undefined> {
    if (localStorageFailure) throw localStorageFailure;
    return localStorageValues.get(key) as T | undefined;
  },
  async setItem(key: string, value: string | number | boolean): Promise<void> {
    localStorageValues.set(key, value);
  },
  async removeItem(key: string): Promise<void> {
    localStorageValues.delete(key);
  },
  _clear(): void {
    localStorageValues.clear();
  },
};
export function __setLocalStorageFailure(error?: Error): void {
  localStorageFailure = error;
}
