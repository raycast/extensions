import {
  Cache,
  environment,
  getPreferenceValues,
  LocalStorage,
} from "@raycast/api";
import fsSync from "fs";
import path from "path";
import { AppItem, Folder, FolderItemType, FolderSortOrder } from "../types";
import { t } from "./i18n";
import { isCustomIconFile } from "./iconExtractor";
import {
  getSortedFolderItems,
  invalidateMissingCheckCache,
  isItemMissing,
  isUrlString,
  normalizeUrlInput,
} from "./itemHelpers";
import {
  IS_WINDOWS,
  isBlockedScriptPath,
  isLocalAbsolutePath,
  isWindowsShellAppTarget,
  normalizePathKey,
} from "./platform";

const STORAGE_KEY = "user_dynamic_app_folders_v3";
export const MAX_SHORTCUT_SLOTS = 5; // Maximum number of dedicated shortcut slots

// Serialized mutex queue so concurrent read-modify-write operations never overwrite each other
let storageQueue: Promise<void> = Promise.resolve();

// Authoritative in-memory session caches to avoid redundant LocalStorage IPC and JSON.parse
let memoryFoldersCache: Folder[] | null = null;
let memoryShowShortcutHintsCache: boolean | null = null;
let lastSerializedFolders: string | null = null;

// Persistent synchronous Cache mirror for 0.1ms Frame-1 rendering across launches
const MIRROR_NAMESPACE = "app_folders_mirror_v1";
const MIRROR_FOLDERS_KEY = "folders_json";
const MIRROR_HINTS_KEY = "shortcut_hints";
let mirrorCacheInstance: Cache | null | undefined;

export function getMirrorCache(): Cache | null {
  if (mirrorCacheInstance !== undefined) return mirrorCacheInstance;
  try {
    fsSync.mkdirSync(environment.supportPath, { recursive: true });
    mirrorCacheInstance = new Cache({ namespace: MIRROR_NAMESPACE });
  } catch {
    mirrorCacheInstance = null;
  }
  return mirrorCacheInstance;
}

function cloneFolders(folders: Folder[]): Folder[] {
  return folders.map((f) => ({ ...f, apps: [...f.apps] }));
}

/**
 * Synchronously reads folders from in-memory or disk Cache mirror for instant Frame-1 rendering.
 */
export function getFoldersSync(): Folder[] | null {
  if (memoryFoldersCache !== null) {
    return cloneFolders(memoryFoldersCache);
  }
  try {
    const cachedRaw = getMirrorCache()?.get(MIRROR_FOLDERS_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (Array.isArray(parsed)) {
        memoryFoldersCache = cloneFolders(parsed as Folder[]);
        lastSerializedFolders = cachedRaw;
        return cloneFolders(memoryFoldersCache);
      }
    }
  } catch {
    // Fallback to async LocalStorage read
  }
  return null;
}

/**
 * Synchronously reads the ⌘1–⌘9 shortcut badge preference from in-memory or disk Cache mirror.
 */
export function getShowShortcutHintsSync(): boolean {
  if (memoryShowShortcutHintsCache !== null) {
    return memoryShowShortcutHintsCache;
  }
  try {
    const cached = getMirrorCache()?.get(MIRROR_HINTS_KEY);
    if (cached === "true" || cached === "false") {
      memoryShowShortcutHintsCache = cached === "true";
      return memoryShowShortcutHintsCache;
    }
    const prefs = getPreferenceValues<Preferences>();
    if (prefs.showShortcutHints !== undefined) {
      memoryShowShortcutHintsCache = prefs.showShortcutHints;
      return prefs.showShortcutHints;
    }
  } catch {
    // Ignore and fallback to true
  }
  memoryShowShortcutHintsCache = true;
  return true;
}

function withStorageLock<T>(operation: () => Promise<T>): Promise<T> {
  const result = storageQueue.then(operation, operation);
  storageQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function generateFolderId(): string {
  return `folder_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

/**
 * Returns the emoji prefix for a folder, supporting both the dedicated `emoji` field
 * and legacy folders where non-image emojis were stored in `icon`.
 */
export function getFolderEmoji(folder: Folder): string {
  if (folder.emoji !== undefined) {
    return folder.emoji.trim();
  }
  if (folder.icon && folder.icon !== "📁" && !isCustomIconFile(folder.icon)) {
    return folder.icon.trim();
  }
  return "";
}

/**
 * Returns a clean display title for a folder.
 * - Custom image file or plain folder ("📁" or empty): shows folder name only
 * - Emoji prefix: shows "🛠️ FolderName"
 */
export function formatFolderTitle(folder: Folder): string {
  const emoji = getFolderEmoji(folder);
  return emoji ? `${emoji} ${folder.name}` : folder.name;
}

const WINDOWS_SYSTEM32_DIR = path.win32.join(
  process.env.SystemRoot || "C:\\Windows",
  "System32",
);

const DEFAULT_UTILITIES_APPS: AppItem[] = IS_WINDOWS
  ? [
      {
        id: path.win32.join(WINDOWS_SYSTEM32_DIR, "calc.exe"),
        name: "Calculator",
        path: path.win32.join(WINDOWS_SYSTEM32_DIR, "calc.exe"),
        type: "app",
      },
      {
        id: path.win32.join(WINDOWS_SYSTEM32_DIR, "Taskmgr.exe"),
        name: "Task Manager",
        path: path.win32.join(WINDOWS_SYSTEM32_DIR, "Taskmgr.exe"),
        type: "app",
      },
      {
        id: path.win32.join(WINDOWS_SYSTEM32_DIR, "notepad.exe"),
        name: "Notepad",
        path: path.win32.join(WINDOWS_SYSTEM32_DIR, "notepad.exe"),
        type: "app",
      },
      {
        id: path.win32.join(WINDOWS_SYSTEM32_DIR, "cmd.exe"),
        name: "Command Prompt",
        path: path.win32.join(WINDOWS_SYSTEM32_DIR, "cmd.exe"),
        type: "app",
      },
    ]
  : [
      {
        id: "/System/Applications/Calculator.app",
        name: "Calculator",
        path: "/System/Applications/Calculator.app",
        type: "app",
      },
      {
        id: "/System/Applications/Utilities/Activity Monitor.app",
        name: "Activity Monitor",
        path: "/System/Applications/Utilities/Activity Monitor.app",
        type: "app",
      },
      {
        id: "/System/Applications/TextEdit.app",
        name: "TextEdit",
        path: "/System/Applications/TextEdit.app",
        type: "app",
      },
      {
        id: "/System/Applications/Utilities/Terminal.app",
        name: "Terminal",
        path: "/System/Applications/Utilities/Terminal.app",
        type: "app",
      },
    ];

// Initial sample folders seeded on fresh install:
// 1. Utilities: Shows live 2x2 frosted glass preview of native OS apps
// 2. Change Folder Icons: Demonstrates custom folder image icons and link items
const INITIAL_SEED_FOLDERS: Folder[] = [
  {
    id: "folder_default_utilities",
    name: t.seedUtilities,
    emoji: "🛠️",
    icon: "",
    slot: 1, // Automatically assigned to shortcut slot 1
    createdAt: Date.now(),
    apps: DEFAULT_UTILITIES_APPS,
  },
  {
    id: "folder_default_custom_icons",
    name: t.seedCustomIconFolder,
    icon: "demo_folder.png",
    slot: 2, // Automatically assigned to shortcut slot 2
    createdAt: Date.now() + 1,
    apps: [
      {
        id: "https://www.raycast.com/infovore28/app-folders",
        name: "Link to App Folders",
        path: "https://www.raycast.com/infovore28/app-folders",
        type: "url",
        keywords: [
          "Link to App Folders",
          "App Folders",
          "https://www.raycast.com/infovore28/app-folders",
        ],
      },
    ],
  },
];

/**
 * Internal unlocked reader. Seeds only when the storage key is completely absent.
 * Throws if stored data is unreadable or corrupted so callers never overwrite user data with sample folders.
 */
async function readFoldersUnlocked(
  forceLocalStorage = false,
): Promise<Folder[]> {
  if (!forceLocalStorage && memoryFoldersCache !== null) {
    return cloneFolders(memoryFoldersCache);
  }

  const rawData = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (rawData === undefined) {
    await saveFoldersUnlocked(INITIAL_SEED_FOLDERS);
    return cloneFolders(INITIAL_SEED_FOLDERS);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    throw new Error(t.loadFoldersError);
  }

  if (!Array.isArray(parsed)) {
    throw new Error(t.loadFoldersError);
  }

  const folders = parsed as Folder[];
  let migrated = false;
  for (const folder of folders) {
    // Migrate removed legacy built-in sample folder name & icon to "Change Folder Icons" + demo_folder.png
    if (folder.id === "folder_default_custom_icons") {
      if (folder.name === "You can change folder icons") {
        folder.name = t.seedCustomIconFolder;
        migrated = true;
      }
      if (folder.icon === "microsoft.png") {
        folder.icon = "demo_folder.png";
        migrated = true;
      }
    }
  }
  if (migrated) {
    await saveFoldersUnlocked(folders);
  } else {
    memoryFoldersCache = cloneFolders(folders);
    lastSerializedFolders = rawData;
    const mirror = getMirrorCache();
    if (mirror && mirror.get(MIRROR_FOLDERS_KEY) !== rawData) {
      mirror.set(MIRROR_FOLDERS_KEY, rawData);
    }
  }
  return cloneFolders(folders);
}

async function saveFoldersUnlocked(folders: Folder[]): Promise<void> {
  const serialized = JSON.stringify(folders);
  await LocalStorage.setItem(STORAGE_KEY, serialized);
  memoryFoldersCache = cloneFolders(folders);
  if (lastSerializedFolders !== serialized) {
    lastSerializedFolders = serialized;
    getMirrorCache()?.set(MIRROR_FOLDERS_KEY, serialized);
  }
}

/**
 * Retrieves all stored folders from LocalStorage.
 */
export async function getFolders(): Promise<Folder[]> {
  return withStorageLock(() => readFoldersUnlocked());
}

/**
 * Finds the first available shortcut slot (1 to 5).
 */
export function findFirstAvailableSlot(folders: Folder[]): number | undefined {
  const occupiedSlots = new Set(folders.map((f) => f.slot).filter(Boolean));
  for (let s = 1; s <= MAX_SHORTCUT_SLOTS; s++) {
    if (!occupiedSlots.has(s)) {
      return s;
    }
  }
  return undefined;
}

/**
 * Creates a new folder and assigns a shortcut slot atomically.
 */
export async function createFolder(
  name: string,
  icon: string = "",
  preferredSlot?: number | null,
  previewStyle: "auto" | "plain" = "auto",
  emoji: string = "",
  sortBy: FolderSortOrder = "manual",
): Promise<Folder> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();

    let assignedSlot: number | undefined;
    if (preferredSlot === null) {
      assignedSlot = undefined;
    } else if (typeof preferredSlot === "number") {
      assignedSlot = preferredSlot;
    } else {
      assignedSlot = findFirstAvailableSlot(folders);
    }

    // Prevent slot duplication: unassign slot from existing folder if taken
    const cleanedFolders = folders.map((f) => {
      if (assignedSlot && f.slot === assignedSlot) {
        return { ...f, slot: undefined };
      }
      return f;
    });

    const trimmedIcon = icon.trim();
    const resolvedIcon = isCustomIconFile(trimmedIcon) ? trimmedIcon : "";
    const resolvedEmoji =
      emoji.trim() ||
      (!isCustomIconFile(trimmedIcon) && trimmedIcon !== "📁"
        ? trimmedIcon
        : "");

    const newFolder: Folder = {
      id: generateFolderId(),
      name: name.trim(),
      icon: resolvedIcon,
      emoji: resolvedEmoji || undefined,
      previewStyle,
      sortBy,
      slot: assignedSlot,
      apps: [],
      createdAt: Date.now(),
    };

    await saveFoldersUnlocked([...cleanedFolders, newFolder]);
    return newFolder;
  });
}

/**
 * Deletes a folder completely. The shortcut slot is released.
 */
export async function deleteFolder(folderId: string): Promise<void> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    const filtered = folders.filter((f) => f.id !== folderId);
    await saveFoldersUnlocked(filtered);
  });
}

/**
 * Updates folder name, icon, slot, or thumbnail style atomically.
 */
export async function updateFolder(
  folderId: string,
  updates: {
    name?: string;
    icon?: string;
    emoji?: string;
    slot?: number | null;
    previewStyle?: "auto" | "plain";
    sortBy?: FolderSortOrder;
  },
): Promise<Folder | null> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    let updatedTarget: Folder | null = null;

    const updated = folders.map((f) => {
      if (f.id === folderId) {
        const nextIcon =
          updates.icon !== undefined
            ? updates.icon.trim()
            : updates.emoji !== undefined && f.icon && !isCustomIconFile(f.icon)
              ? ""
              : f.icon;
        const nextEmoji =
          updates.emoji !== undefined
            ? updates.emoji.trim() || undefined
            : f.emoji;

        updatedTarget = {
          ...f,
          name: updates.name !== undefined ? updates.name.trim() : f.name,
          icon: nextIcon,
          emoji: nextEmoji,
          slot: updates.slot === null ? undefined : (updates.slot ?? f.slot),
          previewStyle:
            updates.previewStyle !== undefined
              ? updates.previewStyle
              : (f.previewStyle ?? "auto"),
          sortBy:
            updates.sortBy !== undefined
              ? updates.sortBy
              : (f.sortBy ?? "manual"),
        };
        return updatedTarget;
      }
      // Prevent slot conflict
      if (updates.slot && f.slot === updates.slot && f.id !== folderId) {
        return { ...f, slot: undefined };
      }
      return f;
    });

    await saveFoldersUnlocked(updated);
    return updatedTarget;
  });
}

/**
 * Finds a folder assigned to a specific slot (1 to 5).
 */
export async function getFolderBySlot(
  slot: number,
): Promise<Folder | undefined> {
  const folders = await getFolders();
  return folders.find((f) => f.slot === slot);
}

/**
 * Adds an app to a folder atomically.
 */
export async function addAppToFolder(
  folderId: string,
  app: AppItem,
): Promise<boolean> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    let added = false;

    const updated = folders.map((f) => {
      if (f.id === folderId) {
        const targetKey = normalizePathKey(app.path);
        const exists = f.apps.some(
          (a) => a.path === app.path || normalizePathKey(a.path) === targetKey,
        );
        if (!exists) {
          added = true;
          return { ...f, apps: [...f.apps, app] };
        }
      }
      return f;
    });

    if (added) {
      await saveFoldersUnlocked(updated);
    }
    return added;
  });
}

/**
 * Removes an app from a folder atomically.
 */
export async function removeAppFromFolder(
  folderId: string,
  appPath: string,
): Promise<void> {
  const targetKey = normalizePathKey(appPath);
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    const updated = folders.map((f) => {
      if (f.id === folderId) {
        return {
          ...f,
          apps: f.apps.filter((a) => normalizePathKey(a.path) !== targetKey),
        };
      }
      return f;
    });
    await saveFoldersUnlocked(updated);
  });
}

/**
 * Reorders an app left or right inside a folder atomically.
 */
export async function moveAppInFolder(
  folderId: string,
  appPath: string,
  direction: "left" | "right",
): Promise<Folder | null> {
  const targetKey = normalizePathKey(appPath);
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    let updatedFolder: Folder | null = null;

    const updatedFolders = folders.map((f) => {
      if (f.id === folderId) {
        const baseApps =
          f.sortBy && f.sortBy !== "manual" ? getSortedFolderItems(f) : f.apps;
        const index = baseApps.findIndex(
          (a) => normalizePathKey(a.path) === targetKey,
        );
        if (index === -1) return f;

        const newIndex = direction === "left" ? index - 1 : index + 1;
        if (newIndex < 0 || newIndex >= baseApps.length) return f;

        const newApps = [...baseApps];
        const [movedApp] = newApps.splice(index, 1);
        newApps.splice(newIndex, 0, movedApp);

        updatedFolder = { ...f, apps: newApps, sortBy: "manual" };
        return updatedFolder;
      }
      return f;
    });

    if (updatedFolder) {
      await saveFoldersUnlocked(updatedFolders);
    }
    return updatedFolder;
  });
}

/**
 * Reorders a folder left or right in the main dashboard atomically.
 */
export async function moveFolder(
  folderId: string,
  direction: "left" | "right",
): Promise<Folder[]> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    const index = folders.findIndex((f) => f.id === folderId);
    if (index === -1) return folders;

    const newIndex = direction === "left" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= folders.length) return folders;

    const updatedFolders = [...folders];
    const [movedFolder] = updatedFolders.splice(index, 1);
    updatedFolders.splice(newIndex, 0, movedFolder);

    await saveFoldersUnlocked(updatedFolders);
    return updatedFolders;
  });
}

/**
 * Moves an app from one folder to another atomically.
 */
export async function moveAppToAnotherFolder(
  fromFolderId: string,
  toFolderId: string,
  appPath: string,
): Promise<{ success: boolean; movedApp?: AppItem }> {
  const targetKey = normalizePathKey(appPath);
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    const sourceFolder = folders.find((f) => f.id === fromFolderId);
    const targetFolder = folders.find((f) => f.id === toFolderId);
    if (!sourceFolder || !targetFolder) return { success: false };

    const app = sourceFolder.apps.find(
      (a) => normalizePathKey(a.path) === targetKey,
    );
    if (!app) return { success: false };

    const alreadyInTarget = targetFolder.apps.some(
      (a) => normalizePathKey(a.path) === targetKey,
    );

    const updatedFolders = folders.map((f) => {
      if (f.id === fromFolderId) {
        return {
          ...f,
          apps: f.apps.filter((a) => normalizePathKey(a.path) !== targetKey),
        };
      }
      if (f.id === toFolderId) {
        return {
          ...f,
          apps: alreadyInTarget ? f.apps : [...f.apps, app],
        };
      }
      return f;
    });

    await saveFoldersUnlocked(updatedFolders);
    return { success: true, movedApp: app };
  });
}

/**
 * Imports and restores folders from a JSON backup atomically.
 * Reconciles duplicate IDs and slot assignments within the backup and against existing folders.
 */
export async function importFoldersJSON(
  jsonString: string,
  mode: "merge" | "replace" = "merge",
): Promise<number> {
  if (jsonString.length > 5 * 1024 * 1024) {
    throw new Error(t.importErrorInvalidJson);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString.trim());
  } catch {
    throw new Error(t.importErrorInvalidJson);
  }

  if (!Array.isArray(parsed)) {
    throw new Error("Invalid format: Expected an array of folders.");
  }

  const seenBackupIds = new Set<string>();
  const seenBackupSlots = new Set<number>();
  const validated: Folder[] = [];

  for (const item of parsed) {
    if (!item || typeof item.name !== "string" || !item.name.trim()) continue;

    let rawId =
      typeof item.id === "string" && item.id.trim()
        ? item.id.trim()
        : generateFolderId();
    if (seenBackupIds.has(rawId)) {
      rawId = generateFolderId();
    }
    seenBackupIds.add(rawId);

    let rawSlot: number | undefined =
      typeof item.slot === "number" &&
      item.slot >= 1 &&
      item.slot <= MAX_SHORTCUT_SLOTS
        ? item.slot
        : undefined;
    if (rawSlot !== undefined) {
      if (seenBackupSlots.has(rawSlot)) {
        rawSlot = undefined;
      } else {
        seenBackupSlots.add(rawSlot);
      }
    }

    const validApps: AppItem[] = [];
    const seenAppPaths = new Set<string>();
    if (Array.isArray(item.apps)) {
      for (const a of item.apps as AppItem[]) {
        if (
          !a ||
          typeof a.path !== "string" ||
          !a.path.trim() ||
          typeof a.name !== "string" ||
          !a.name.trim()
        ) {
          continue;
        }

        const trimmedPath = a.path.trim();
        const isUrlItem = a.type === "url" || isUrlString(trimmedPath);
        let safePath = trimmedPath;
        let resolvedType: FolderItemType | undefined;

        if (isUrlItem) {
          const normalized = normalizeUrlInput(trimmedPath);
          if (!normalized) continue;
          safePath = normalized;
          resolvedType = "url";
        } else {
          const isAllowedLocalTarget =
            (isLocalAbsolutePath(trimmedPath) ||
              (IS_WINDOWS && isWindowsShellAppTarget(trimmedPath))) &&
            !isBlockedScriptPath(trimmedPath);
          if (!isAllowedLocalTarget) continue;
          resolvedType =
            a.type === "folder" || a.type === "file" || a.type === "app"
              ? a.type
              : undefined;
        }

        const dedupeKey = normalizePathKey(safePath);
        if (seenAppPaths.has(dedupeKey)) continue;
        seenAppPaths.add(dedupeKey);

        const safeCustomIcon =
          typeof a.customIcon === "string" && isCustomIconFile(a.customIcon)
            ? a.customIcon.trim()
            : undefined;
        const safeWindowsAppId =
          typeof a.windowsAppId === "string" && a.windowsAppId.trim()
            ? a.windowsAppId.trim()
            : undefined;
        const safeKeywords = Array.isArray(a.keywords)
          ? a.keywords
              .filter(
                (k): k is string =>
                  typeof k === "string" && k.trim().length > 0,
              )
              .slice(0, 30)
          : undefined;

        validApps.push({
          id: typeof a.id === "string" && a.id.trim() ? a.id : safePath,
          name: a.name.trim(),
          path: safePath,
          type: resolvedType,
          windowsAppId: safeWindowsAppId,
          customIcon: safeCustomIcon,
          keywords: safeKeywords,
          launchCount:
            typeof a.launchCount === "number" &&
            Number.isFinite(a.launchCount) &&
            a.launchCount >= 0
              ? a.launchCount
              : undefined,
          lastLaunchedAt:
            typeof a.lastLaunchedAt === "number" &&
            Number.isFinite(a.lastLaunchedAt) &&
            a.lastLaunchedAt >= 0
              ? a.lastLaunchedAt
              : undefined,
        });
      }
    }

    const sortBy: FolderSortOrder | undefined =
      item.sortBy === "mostUsed" ||
      item.sortBy === "recent" ||
      item.sortBy === "alphabetical" ||
      item.sortBy === "manual"
        ? item.sortBy
        : undefined;

    const rawIcon = typeof item.icon === "string" ? item.icon.trim() : "";
    const safeFolderIcon = isCustomIconFile(rawIcon) ? rawIcon : "";
    const rawEmoji = typeof item.emoji === "string" ? item.emoji.trim() : "";
    const safeEmoji =
      rawEmoji ||
      (!isCustomIconFile(rawIcon) && rawIcon && rawIcon !== "📁"
        ? rawIcon
        : "");

    validated.push({
      id: rawId,
      name: item.name.trim(),
      icon: safeFolderIcon,
      emoji: safeEmoji || undefined,
      previewStyle: item.previewStyle === "plain" ? "plain" : "auto",
      sortBy,
      slot: rawSlot,
      apps: validApps,
      createdAt:
        typeof item.createdAt === "number" && Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
    });
  }

  if (validated.length === 0) {
    throw new Error("No valid folders found in backup.");
  }

  invalidateMissingCheckCache();

  return withStorageLock(async () => {
    if (mode === "replace") {
      await saveFoldersUnlocked(validated);
      return validated.length;
    }

    // Merge mode: read existing folders and reconcile IDs and slots
    const current = await readFoldersUnlocked();
    const currentByName = new Map(
      current.map((f) => [f.name.toLowerCase(), f]),
    );
    const usedIds = new Set(current.map((f) => f.id));
    const usedSlots = new Set(
      current
        .map((f) => f.slot)
        .filter((s): s is number => typeof s === "number"),
    );

    for (const val of validated) {
      const existing = currentByName.get(val.name.toLowerCase());
      if (existing) {
        const existingPaths = new Set(
          existing.apps.map((a) => normalizePathKey(a.path)),
        );
        const newApps = val.apps.filter(
          (a) => !existingPaths.has(normalizePathKey(a.path)),
        );
        existing.apps.push(...newApps);
        if (
          existing.slot === undefined &&
          val.slot !== undefined &&
          !usedSlots.has(val.slot)
        ) {
          existing.slot = val.slot;
          usedSlots.add(val.slot);
        }
      } else {
        // Assign a fresh ID if the imported ID collides with an existing (e.g. renamed) folder
        let reconciledId = val.id;
        while (usedIds.has(reconciledId)) {
          reconciledId = generateFolderId();
        }
        usedIds.add(reconciledId);

        // Unassign slot if already occupied by an existing folder
        let reconciledSlot = val.slot;
        if (reconciledSlot !== undefined) {
          if (usedSlots.has(reconciledSlot)) {
            reconciledSlot = undefined;
          } else {
            usedSlots.add(reconciledSlot);
          }
        }

        const newFolder: Folder = {
          ...val,
          id: reconciledId,
          slot: reconciledSlot,
        };
        current.push(newFolder);
        currentByName.set(newFolder.name.toLowerCase(), newFolder);
      }
    }

    await saveFoldersUnlocked(current);
    return validated.length;
  });
}

const SETTINGS_SHOW_SHORTCUT_HINTS = "settings_show_shortcut_hints";

/**
 * Retrieves whether ⌘1–⌘9 shortcut badges should be displayed.
 * LocalStorage setting takes precedence, falling back to package.json preference (default true).
 */
export async function getShowShortcutHints(): Promise<boolean> {
  if (memoryShowShortcutHintsCache !== null) {
    return memoryShowShortcutHintsCache;
  }
  try {
    const stored = await LocalStorage.getItem<boolean>(
      SETTINGS_SHOW_SHORTCUT_HINTS,
    );
    if (stored !== undefined) {
      memoryShowShortcutHintsCache = stored;
      getMirrorCache()?.set(MIRROR_HINTS_KEY, String(stored));
      return stored;
    }

    const prefs = getPreferenceValues<Preferences>();
    if (prefs.showShortcutHints !== undefined) {
      memoryShowShortcutHintsCache = prefs.showShortcutHints;
      getMirrorCache()?.set(MIRROR_HINTS_KEY, String(prefs.showShortcutHints));
      return prefs.showShortcutHints;
    }
  } catch {
    // Ignore and fallback to true
  }
  memoryShowShortcutHintsCache = true;
  return true;
}

/**
 * Persists the ⌘1–⌘9 shortcut badge display state to LocalStorage and sync mirror.
 */
export async function setShowShortcutHints(show: boolean): Promise<void> {
  await LocalStorage.setItem(SETTINGS_SHOW_SHORTCUT_HINTS, show);
  memoryShowShortcutHintsCache = show;
  getMirrorCache()?.set(MIRROR_HINTS_KEY, String(show));
}

/**
 * Silently revalidates folders & shortcut badge setting against LocalStorage.
 * Returns `changed: false` when cached data matches LocalStorage so callers can skip re-rendering.
 */
export async function revalidateStorageSnapshot(): Promise<{
  folders: Folder[];
  showShortcutHints: boolean;
  changed: boolean;
}> {
  return withStorageLock(async () => {
    const prevFoldersRaw = lastSerializedFolders;
    const prevHints = memoryShowShortcutHintsCache;

    const folders = await readFoldersUnlocked(true);
    const nextFoldersRaw = lastSerializedFolders;

    const storedHints = await LocalStorage.getItem<boolean>(
      SETTINGS_SHOW_SHORTCUT_HINTS,
    );
    const prefs = getPreferenceValues<Preferences>();
    const showShortcutHints =
      storedHints !== undefined
        ? storedHints
        : (prefs.showShortcutHints ?? true);

    memoryShowShortcutHintsCache = showShortcutHints;
    const mirror = getMirrorCache();
    if (mirror && mirror.get(MIRROR_HINTS_KEY) !== String(showShortcutHints)) {
      mirror.set(MIRROR_HINTS_KEY, String(showShortcutHints));
    }

    const changed =
      prevFoldersRaw !== nextFoldersRaw || prevHints !== showShortcutHints;

    return { folders, showShortcutHints, changed };
  });
}

/**
 * Updates an item's display name, URL path, or custom icon inside a folder atomically.
 */
export async function updateItemInFolder(
  folderId: string,
  itemId: string,
  updates: { name?: string; path?: string; customIcon?: string },
): Promise<AppItem | null> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    let updatedItem: AppItem | null = null;

    const updatedFolders = folders.map((f) => {
      if (f.id !== folderId) return f;

      const nextApps = f.apps.map((a) => {
        if (a.id !== itemId && a.path !== itemId) return a;

        const nextPath =
          updates.path !== undefined ? updates.path.trim() : a.path;
        const nextPathKey = normalizePathKey(nextPath);
        if (nextPathKey !== normalizePathKey(a.path)) {
          const duplicate = f.apps.some(
            (other) =>
              other !== a && normalizePathKey(other.path) === nextPathKey,
          );
          if (duplicate) {
            throw new Error(t.duplicateItemUrlError);
          }
        }

        const nextName =
          updates.name !== undefined ? updates.name.trim() : a.name;
        const nextCustomIcon =
          updates.customIcon !== undefined
            ? updates.customIcon.trim() || undefined
            : a.customIcon;
        const nextKeywords = Array.from(
          new Set([nextName, ...(a.keywords ?? [])]),
        );

        updatedItem = {
          ...a,
          id: updates.path !== undefined ? nextPath : a.id,
          name: nextName,
          path: nextPath,
          customIcon: nextCustomIcon,
          keywords: nextKeywords,
        };
        return updatedItem;
      });

      return updatedItem ? { ...f, apps: nextApps } : f;
    });

    if (updatedItem) {
      invalidateMissingCheckCache(itemId);
      await saveFoldersUnlocked(updatedFolders);
    }
    return updatedItem;
  });
}

/**
 * Increments launchCount and updates lastLaunchedAt for launched items atomically.
 */
export async function recordItemsLaunched(
  itemPaths: string[],
  folderId?: string,
): Promise<void> {
  if (itemPaths.length === 0) return;
  const pathKeySet = new Set(itemPaths.map(normalizePathKey));
  const now = Date.now();

  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    let changed = false;

    const updated = folders.map((f) => {
      if (folderId && f.id !== folderId) return f;
      let folderChanged = false;
      const nextApps = f.apps.map((a) => {
        if (!pathKeySet.has(normalizePathKey(a.path))) return a;
        folderChanged = true;
        changed = true;
        return {
          ...a,
          launchCount: (a.launchCount ?? 0) + 1,
          lastLaunchedAt: now,
        };
      });
      return folderChanged ? { ...f, apps: nextApps } : f;
    });

    if (changed) {
      await saveFoldersUnlocked(updated);
    }
  });
}

/**
 * Removes missing (uninstalled or moved) local items from a single folder atomically.
 */
export async function removeMissingItemsFromFolder(
  folderId: string,
): Promise<number> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    let removedCount = 0;

    const updated = folders.map((f) => {
      if (f.id !== folderId) return f;
      const kept = f.apps.filter((a) => !isItemMissing(a));
      removedCount = f.apps.length - kept.length;
      return removedCount > 0 ? { ...f, apps: kept } : f;
    });

    if (removedCount > 0) {
      invalidateMissingCheckCache();
      await saveFoldersUnlocked(updated);
    }
    return removedCount;
  });
}

/**
 * Removes missing (uninstalled or moved) local items across all folders atomically.
 */
export async function removeAllMissingItems(): Promise<number> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    let removedCount = 0;

    const updated = folders.map((f) => {
      const kept = f.apps.filter((a) => !isItemMissing(a));
      const diff = f.apps.length - kept.length;
      if (diff > 0) {
        removedCount += diff;
        return { ...f, apps: kept };
      }
      return f;
    });

    if (removedCount > 0) {
      invalidateMissingCheckCache();
      await saveFoldersUnlocked(updated);
    }
    return removedCount;
  });
}

/**
 * Resets all stored folders back to the initial default seed folders atomically.
 */
export async function resetToDefaultFolders(): Promise<Folder[]> {
  return withStorageLock(async () => {
    const freshSeed = INITIAL_SEED_FOLDERS.map((f) => ({
      ...f,
      apps: [...f.apps],
    }));
    await saveFoldersUnlocked(freshSeed);
    return freshSeed;
  });
}
