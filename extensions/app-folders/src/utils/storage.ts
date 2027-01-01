import { getPreferenceValues, LocalStorage } from "@raycast/api";
import path from "path";
import {
  AppItem,
  Folder,
  FolderItemType,
  FolderSortOrder,
  FolderViewMode,
} from "../types";
import { t } from "./i18n";
import { isCustomIconFile } from "./iconExtractor";
import {
  getItemType,
  getSortedFolderItems,
  invalidateMissingCheckCache,
  isItemMissing,
  isUrlString,
  normalizeUrlInput,
} from "./itemHelpers";
import {
  createSafeCacheGetter,
  IS_WINDOWS,
  isBlockedScriptPath,
  isLocalAbsolutePath,
  isWindowsShellAppTarget,
  normalizePathKey,
} from "./platform";

const STORAGE_KEY = "user_dynamic_app_folders_v3";
export const MAX_SHORTCUT_SLOTS = 5;
export const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024;

export function serializeFoldersBackup(folders: Folder[]): string {
  const pretty = JSON.stringify(folders, null, 2);
  if (Buffer.byteLength(pretty, "utf8") <= MAX_BACKUP_FILE_BYTES) {
    return pretty;
  }
  const compact = JSON.stringify(folders);
  if (Buffer.byteLength(compact, "utf8") <= MAX_BACKUP_FILE_BYTES) {
    return compact;
  }
  throw new Error(t.importErrorFileTooLarge);
}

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
export const getMirrorCache = createSafeCacheGetter(MIRROR_NAMESPACE);

function cloneFolders(folders: Folder[]): Folder[] {
  return folders.map((f) => ({
    ...f,
    apps: f.apps.map((a) => ({
      ...a,
      keywords: a.keywords ? [...a.keywords] : undefined,
    })),
  }));
}

function isValidSlot(slot: unknown): slot is number {
  return (
    typeof slot === "number" &&
    Number.isInteger(slot) &&
    slot >= 1 &&
    slot <= MAX_SHORTCUT_SLOTS
  );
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
const VALID_GRID_COLUMNS = new Set([4, 5, 6, 8]);

export function getGridColumns(): number {
  try {
    const raw = getPreferenceValues<Preferences>().gridColumns;
    if (raw) {
      const parsed = parseInt(raw, 10);
      if (VALID_GRID_COLUMNS.has(parsed)) {
        return parsed;
      }
    }
  } catch {
    return 6;
  }
  return 6;
}

export async function createFolder(
  name: string,
  icon: string = "",
  preferredSlot?: number | null,
  previewStyle: "auto" | "plain" = "auto",
  emoji: string = "",
  sortBy: FolderSortOrder = "manual",
  viewMode: FolderViewMode = "grid",
  initialApps: AppItem[] = [],
): Promise<Folder> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error(t.requiredFieldError);
  }
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();

    let assignedSlot: number | undefined;
    if (preferredSlot === null) {
      assignedSlot = undefined;
    } else if (isValidSlot(preferredSlot)) {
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

    const dedupedApps: AppItem[] = [];
    const seenKeys = new Set<string>();
    for (const app of initialApps) {
      const key = normalizePathKey(app.path);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      dedupedApps.push(app);
    }

    const newFolder: Folder = {
      id: generateFolderId(),
      name: trimmedName,
      icon: resolvedIcon,
      emoji: resolvedEmoji || undefined,
      previewStyle,
      sortBy,
      viewMode: viewMode === "list" ? "list" : undefined,
      slot: assignedSlot,
      apps: dedupedApps,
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
    viewMode?: FolderViewMode;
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

        const resolvedSlot =
          updates.slot === null
            ? undefined
            : isValidSlot(updates.slot)
              ? updates.slot
              : f.slot;
        updatedTarget = {
          ...f,
          name:
            updates.name !== undefined && updates.name.trim().length > 0
              ? updates.name.trim()
              : f.name,
          icon: nextIcon,
          emoji: nextEmoji,
          slot: resolvedSlot,
          previewStyle:
            updates.previewStyle !== undefined
              ? updates.previewStyle
              : (f.previewStyle ?? "auto"),
          sortBy:
            updates.sortBy !== undefined
              ? updates.sortBy
              : (f.sortBy ?? "manual"),
          viewMode:
            updates.viewMode !== undefined
              ? updates.viewMode === "list"
                ? "list"
                : undefined
              : f.viewMode,
        };
        return updatedTarget;
      }
      // Prevent slot conflict
      if (
        isValidSlot(updates.slot) &&
        f.slot === updates.slot &&
        f.id !== folderId
      ) {
        return { ...f, slot: undefined };
      }
      return f;
    });

    await saveFoldersUnlocked(updated);
    return updatedTarget;
  });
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
          (a) => normalizePathKey(a.path) === targetKey,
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

export async function duplicateFolder(
  folderId: string,
): Promise<Folder | null> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    const sourceIndex = folders.findIndex((f) => f.id === folderId);
    if (sourceIndex === -1) return null;

    const source = folders[sourceIndex];
    const existingNames = new Set(folders.map((f) => f.name.toLowerCase()));
    let copyName = `${source.name} Copy`;
    let suffix = 2;
    while (existingNames.has(copyName.toLowerCase())) {
      copyName = `${source.name} Copy ${suffix}`;
      suffix += 1;
    }

    const duplicated: Folder = {
      ...source,
      id: generateFolderId(),
      name: copyName,
      slot: undefined,
      apps: source.apps.map((a) => ({
        ...a,
        keywords: a.keywords ? [...a.keywords] : undefined,
      })),
      createdAt: Date.now(),
    };

    const updatedFolders = [...folders];
    updatedFolders.splice(sourceIndex + 1, 0, duplicated);
    await saveFoldersUnlocked(updatedFolders);
    return duplicated;
  });
}

export interface ImportFoldersResult {
  importedCount: number;
  resetBrowserCount: number;
}

/**
 * Imports and restores folders from a JSON backup atomically.
 * Reconciles duplicate IDs and slot assignments within the backup and against existing folders.
 */
export async function importFoldersJSON(
  jsonString: string,
  mode: "merge" | "replace" = "merge",
): Promise<ImportFoldersResult> {
  if (Buffer.byteLength(jsonString, "utf8") > MAX_BACKUP_FILE_BYTES) {
    throw new Error(t.importErrorFileTooLarge);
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

  const hasOpenWithApp = parsed.some(
    (item) =>
      item &&
      Array.isArray(item.apps) &&
      item.apps.some(
        (a: unknown) =>
          a &&
          typeof a === "object" &&
          typeof (a as { openWithApp?: unknown }).openWithApp === "string" &&
          (a as { openWithApp: string }).openWithApp.trim().length > 0,
      ),
  );
  const browserValidator = hasOpenWithApp ? await import("./apps") : null;
  const installedBrowsers = browserValidator
    ? await browserValidator.getInstalledBrowsers(true)
    : [];

  const seenBackupIds = new Set<string>();
  const seenBackupSlots = new Set<number>();
  const resetBrowserKeys = new Set<string>();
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

    let rawSlot: number | undefined = isValidSlot(item.slot)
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

        const hasRawOpenWithApp =
          resolvedType === "url" &&
          /^https?:\/\//i.test(safePath) &&
          typeof a.openWithApp === "string" &&
          a.openWithApp.trim().length > 0;
        const safeOpenWithApp =
          hasRawOpenWithApp && browserValidator
            ? browserValidator.findMatchingBrowser(
                a.openWithApp,
                installedBrowsers,
              )?.path
            : undefined;
        if (hasRawOpenWithApp && !safeOpenWithApp) {
          resetBrowserKeys.add(`${rawId}\0${dedupeKey}`);
        }

        validApps.push({
          id: typeof a.id === "string" && a.id.trim() ? a.id : safePath,
          name: a.name.trim().slice(0, 200),
          path: safePath,
          type: resolvedType,
          windowsAppId: safeWindowsAppId,
          customIcon: safeCustomIcon,
          keywords: safeKeywords,
          launchCount:
            typeof a.launchCount === "number" &&
            Number.isInteger(a.launchCount) &&
            a.launchCount >= 0
              ? a.launchCount
              : undefined,
          lastLaunchedAt:
            typeof a.lastLaunchedAt === "number" &&
            Number.isFinite(a.lastLaunchedAt) &&
            a.lastLaunchedAt >= 0
              ? a.lastLaunchedAt
              : undefined,
          excludeFromLaunchAll:
            a.excludeFromLaunchAll === true ? true : undefined,
          openWithApp: safeOpenWithApp,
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
      name: item.name.trim().slice(0, 200),
      icon: safeFolderIcon,
      emoji: safeEmoji ? safeEmoji.slice(0, 16) : undefined,
      previewStyle: item.previewStyle === "plain" ? "plain" : "auto",
      sortBy,
      viewMode: item.viewMode === "list" ? "list" : undefined,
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
      return {
        importedCount: validated.length,
        resetBrowserCount: resetBrowserKeys.size,
      };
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
    let resetBrowserCount = 0;

    for (const val of validated) {
      const existing = currentByName.get(val.name.toLowerCase());
      if (existing) {
        const existingPaths = new Set(
          existing.apps.map((a) => normalizePathKey(a.path)),
        );
        const newApps = val.apps.filter(
          (a) => !existingPaths.has(normalizePathKey(a.path)),
        );
        for (const added of newApps) {
          if (
            resetBrowserKeys.has(`${val.id}\0${normalizePathKey(added.path)}`)
          ) {
            resetBrowserCount += 1;
          }
        }
        for (const added of newApps) {
          if (resetBrowserKeys.has(`${val.id}\0${normalizePathKey(added.path)}`)) {
            resetBrowserCount += 1;
          }
        }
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
        for (const added of val.apps) {
          if (
            resetBrowserKeys.has(`${val.id}\0${normalizePathKey(added.path)}`)
          ) {
            resetBrowserCount += 1;
          }
        }
        for (const added of val.apps) {
          if (resetBrowserKeys.has(`${val.id}\0${normalizePathKey(added.path)}`)) {
            resetBrowserCount += 1;
          }
        }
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
    return { importedCount: validated.length, resetBrowserCount };
  });
}

const SETTINGS_SHOW_SHORTCUT_HINTS = "settings_show_shortcut_hints";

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
  updates: {
    name?: string;
    path?: string;
    customIcon?: string;
    keywords?: string[];
    excludeFromLaunchAll?: boolean;
    openWithApp?: string;
  },
): Promise<AppItem | null> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    let updatedItem: AppItem | null = null;

    const itemKey = normalizePathKey(itemId);
    const updatedFolders = folders.map((f) => {
      if (f.id !== folderId) return f;

      const nextApps = f.apps.map((a) => {
        if (a.id !== itemId && normalizePathKey(a.path) !== itemKey) return a;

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
          updates.name !== undefined && updates.name.trim().length > 0
            ? updates.name.trim()
            : a.name;
        const effectiveType = getItemType({ ...a, path: nextPath });
        const nextCustomIcon =
          updates.customIcon !== undefined
            ? updates.customIcon.trim() || undefined
            : a.customIcon;
        const nextKeywords =
          updates.keywords !== undefined
            ? Array.from(
                new Set([
                  nextName,
                  ...(effectiveType === "url" ? [nextPath] : []),
                  ...updates.keywords.map((k) => k.trim()).filter(Boolean),
                ]),
              ).slice(0, 30)
            : Array.from(new Set([nextName, ...(a.keywords ?? [])])).slice(
                0,
                30,
              );
        const nextExclude =
          updates.excludeFromLaunchAll !== undefined
            ? updates.excludeFromLaunchAll
              ? true
              : undefined
            : a.excludeFromLaunchAll;
        const nextOpenWithApp =
          effectiveType !== "url"
            ? undefined
            : updates.openWithApp !== undefined
              ? updates.openWithApp.trim() || undefined
              : a.openWithApp;

        updatedItem = {
          ...a,
          id: updates.path !== undefined ? nextPath : a.id,
          name: nextName,
          path: nextPath,
          customIcon: nextCustomIcon,
          keywords: nextKeywords,
          excludeFromLaunchAll: nextExclude,
          openWithApp: nextOpenWithApp,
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

async function removeMissingItems(folderId?: string): Promise<number> {
  return withStorageLock(async () => {
    const folders = await readFoldersUnlocked();
    let removedCount = 0;

    const updated = folders.map((f) => {
      if (folderId && f.id !== folderId) return f;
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

export function removeMissingItemsFromFolder(
  folderId: string,
): Promise<number> {
  return removeMissingItems(folderId);
}

export function removeAllMissingItems(): Promise<number> {
  return removeMissingItems();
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
