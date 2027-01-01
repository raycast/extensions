import { IS_WINDOWS } from "./platform";

/**
 * User-facing UI strings (English only, OS-aware for macOS and Windows)
 */
const FILE_MANAGER_NAME = IS_WINDOWS ? "File Explorer" : "Finder";
const OS_APPS_NAME = IS_WINDOWS ? "Windows apps" : "Mac apps";
const OS_DEVICE_NAME = IS_WINDOWS ? "PC" : "Mac";
const SHORTCUT_RANGE_LABEL = IS_WINDOWS ? "Ctrl+1–9" : "⌘1–⌘9";
const PASTE_ICON_SHORTCUT_HINT = IS_WINDOWS ? "Ctrl+Shift+V" : "⇧⌘V";
const COPY_FILE_SHORTCUT_HINT = IS_WINDOWS ? "Ctrl+C" : "⌘C";
const APP_TARGET_LABEL = IS_WINDOWS
  ? "application (.exe, .lnk)"
  : ".app bundle";
const ICON_EXTS_HINT = IS_WINDOWS ? ".png, .ico, .jpg" : ".png, .ico, .icns";

export const t = {
  // Common & Errors
  errorTitle: "Something Went Wrong",
  loadFoldersError: "Couldn't load your folders.",

  // Section Headers
  openSection: "Open",
  launchSection: "Open",
  appManagementSection: "Manage Apps",
  folderManagementSection: "Manage Folder",
  quickLaunchSection: "Quick Launch",
  quickOpenSection: "Quick Open",
  backupSection: "Backup & Restore",

  // Dashboard & Navigation
  allFoldersTitle: "App Folders",
  searchFoldersPlaceholder: "Search folders or apps...",
  searchFolderAppsPlaceholder: (name: string) => `Search in ${name}...`,
  emptyFoldersTitle: "No Folders Yet",
  emptyFoldersDesc: "Press Enter to create your first app folder.",
  createFolder: "New Folder",
  openFolder: "Open Folder",
  folderSettings: "Edit Folder",
  deleteFolder: "Delete Folder",
  deleteFolderConfirmTitle: (name: string) => `Delete "${name}"?`,
  deleteFolderConfirmMessage: `This only removes the folder from Raycast. Your installed ${OS_APPS_NAME} won't be affected.`,
  delete: "Delete",
  folderDeleted: "Folder Deleted",
  folderNotFoundTitle: "Folder Not Found",
  loadFoldersErrorTitle: "Failed to Load Folders",
  retry: "Retry",

  // Feature 2: Launch All Apps
  startingObsidianToast: "Starting Obsidian...",
  openAllApps: "Open All Apps in Folder",
  launchAllSuccessTitle: "Opened Folder",
  launchAllSuccessMessage: (count: number, name: string) =>
    `Opened ${count} ${count === 1 ? "item" : "items"} in "${name}".`,
  launchAllPartialTitle: "Some Items Couldn't Be Opened",
  launchAllPartialMessage: (opened: number, failedNames: string[]) =>
    `Opened ${opened} ${opened === 1 ? "item" : "items"}. Couldn't open: ${failedNames.join(", ")}.`,
  launchAllFailedTitle: "Couldn't Open Items",
  launchAllFailedMessage: (failedNames: string[]) =>
    `Make sure ${failedNames.join(", ")} ${failedNames.length === 1 ? "is" : "are"} still installed on your ${OS_DEVICE_NAME}.`,
  noAppsToLaunch: "This folder is empty.",

  // Folder Grid View
  emptyFolderTitle: (name: string) => `"${name}" is Empty`,
  emptyFolderDesc: "Press Enter to add apps to this folder.",
  launchApp: (name: string) => `Open ${name}`,
  launchFailedTitle: "Couldn't Open App",
  addApp: "Add or Remove Apps",
  moveLeft: "Move Left",
  moveRight: "Move Right",
  moveUp: "Move Up",
  moveDown: "Move Down",
  removeApp: "Remove from Folder",
  appRemovedTitle: "Removed from Folder",
  appRemovedMessage: (name: string) => `${name} was removed.`,
  back: "Back to Folders",
  appsCount: (count: number) => `${count} ${count === 1 ? "item" : "items"}`,

  // Forms & Feature 3: Preview Style
  folderName: "Folder Name",
  folderNamePlaceholder: "e.g. Microsoft, Design, Utilities",
  folderIcon: "Folder Icon",
  folderIconDesc: `Choose a custom image (${ICON_EXTS_HINT}), or leave empty to use the transparent app box style.`,
  folderPreviewStyle: "Folder Thumbnail Style",
  previewStyleAuto: "App Box (Show mini app icons in a translucent box)",
  previewStylePlain: IS_WINDOWS
    ? "Plain Folder (Classic folder)"
    : "Plain Folder (Classic macOS folder)",
  folderPreviewStyleDesc:
    "When no custom image is selected, choose whether to show mini app icons inside a translucent container or a classic folder.",
  folderIconEmoji: "Emoji Prefix",
  folderIconEmojiPlaceholder: "Optional (leave blank for folder name only)",
  folderIconEmojiInfo: IS_WINDOWS
    ? "Tip: Press Windows + . (Win + Period) to open the Windows emoji picker."
    : "Tip: Press Control + Command + Space (⌃⌘Space) to open the macOS emoji viewer.",
  resetToDefaultIcon: "Reset to Default Folder Icon",
  shortcutSlot: "Shortcut Slot",
  noSlot: "None (Open from All App Folders)",
  slotN: (n: number) => `Slot ${n} (App Folder ${n})`,
  slotAvailable: (n: number) => `Slot ${n} — Available`,
  slotOccupied: (n: number, folderName: string) =>
    `Slot ${n} — Used by "${folderName}"`,
  slotCurrent: (n: number) => `Slot ${n} — Currently assigned`,
  slotDesc:
    "Assign a slot (1–5) to open this folder from anywhere using a global hotkey in Raycast Settings → Extensions → App Folders.",
  createFolderSubmit: "Create Folder",
  saveSettingsSubmit: "Save Changes",
  folderCreatedTitle: "Folder Created",
  folderCreatedMessage: (name: string, slot?: number) =>
    `"${name}" is ready${slot ? ` (Slot ${slot})` : ""}.`,
  folderUpdatedTitle: "Changes Saved",
  folderUpdatedMessage: (name: string) => `Updated "${name}".`,

  // Add App View
  addAppSearchPlaceholder: "Search apps...",
  addAppSectionTitle: (name: string) => `Apps for "${name}"`,
  addToFolder: "Add to Folder (Keep Open)",
  removeFromFolder: "Remove from Folder (Keep Open)",
  addAndReturn: "Add & Return to Folder",
  doneReturnToFolder: "Done",
  alreadyAdded: "Added",
  canAdd: "Add",
  appAddedTitle: "Added to Folder",
  appAddedMessage: (appName: string, folderName: string) =>
    `Added ${appName} to "${folderName}".`,
  addCustomAppAction: `Add App, File, or Folder from ${FILE_MANAGER_NAME}...`,
  addCustomAppSubmit: "Add Selected Items",
  addCustomAppPickerTitle: "App, File, or Folder",
  addCustomAppPickerDesc: `Pick any ${APP_TARGET_LABEL}, file (e.g. PDF), or ${FILE_MANAGER_NAME} folder (including external drives), or press ${PASTE_ICON_SHORTCUT_HINT} to paste from Clipboard.`,
  invalidAppBundleTitle: "Invalid Selection",
  invalidAppBundleMessage: `Please select a valid ${APP_TARGET_LABEL}, file, or folder.`,
  noValidClipboardImageMessage: `Copy an image file in ${FILE_MANAGER_NAME} (${COPY_FILE_SHORTCUT_HINT}) and try again.`,
  pasteAppAction: "Paste App, File, or Folder from Clipboard",
  refreshAppsAction: "Refresh App List",
  appsRefreshedToast: "App list updated",

  // Feature 1: Quicklinks
  createFolderQuicklink: "Create Quicklink to Folder",

  // Feature 2: Quit Running Apps
  quitApp: (name: string) => `Quit ${name}`,
  quitAllApps: "Quit All Apps in Folder",
  forceQuitApp: (name: string) => `Force Quit ${name}`,
  forceQuitAllApps: "Force Quit All Running Apps",
  forceQuitConfirmTitle: (name: string) => `Force Quit "${name}"?`,
  forceQuitConfirmMessage: "Unsaved changes in this app may be lost.",
  forceQuitAllConfirmTitle: (folderName: string) =>
    `Force Quit All Running Apps in "${folderName}"?`,
  forceQuitAllConfirmMessage: "Unsaved changes in running apps may be lost.",
  quitGracefulFailedTitle: (name: string) => `Couldn't Quit ${name} Gracefully`,
  quitGracefulFailedAllTitle: "Couldn't Quit Running Apps Gracefully",
  quitGracefulFailedMessage: "Close the window directly or use Force Quit.",
  quitAppSuccessTitle: (name: string) => `Quit ${name}`,
  quitAllSuccessTitle: "Quit Running Apps",
  quitAllSuccessMessage: (count: number, folderName: string) =>
    `Quit ${count} running ${count === 1 ? "app" : "apps"} in "${folderName}".`,
  noRunningAppsTitle: "No Running Apps in Folder",

  // Feature 3: Smart Sorting
  sortItemsBy: "Sort Items By",
  sortManual: "Manual Order",
  sortMostUsed: "Most Used",
  sortRecent: "Recently Launched",
  sortAlphabetical: "Name (A–Z)",
  sortUpdatedToast: (label: string) => `Sorted by ${label}`,

  // Feature 4: Running & Missing Detection
  runningBadgeTooltip: "Currently Running",
  missingItemTooltip: (p: string) => `Missing on disk: ${p}`,
  missingCountBadge: (count: number) => `${count} missing`,
  cleanUpMissingFolder: (count: number) => `Clean Up Missing Items (${count})`,
  cleanUpMissingAll: (count: number) => `Clean Up All Missing Items (${count})`,
  cleanUpConfirmTitle: "Remove Missing Items?",
  cleanUpConfirmMessage: (count: number) =>
    `This will remove ${count} uninstalled or moved ${count === 1 ? "item" : "items"} from your folder.`,
  cleanUpSuccessToast: (count: number) =>
    `Removed ${count} missing ${count === 1 ? "item" : "items"}`,

  // Feature 5: URL & Website Items
  addUrlAction: "Add URL or Website...",
  addUrlSubmit: "Add URL to Folder",
  urlFieldTitle: "URL or Deeplink",
  urlFieldPlaceholder: "https://github.com or obsidian://open?vault=Notes",
  urlNameFieldTitle: "Display Name",
  urlNameFieldPlaceholder: "Optional (auto-filled from domain if blank)",
  invalidUrlError: "Please enter a valid URL",
  pasteUrlAction: "Paste URL from Clipboard",
  copyUrl: "Copy URL",
  editItemAction: "Edit Item Name & Icon",
  itemNameFieldTitle: "Display Name",
  itemNameFieldPlaceholder: "Enter display name",
  itemLocationLabel: "Location",
  itemCustomIconTitle: "Custom Icon",
  itemCustomIconDesc: `Choose a custom image (${ICON_EXTS_HINT}), or leave empty to use the default icon.`,
  resetItemIconAction: "Reset to Default Item Icon",
  pasteIconAction: "Paste Icon from Clipboard",
  duplicateItemUrlError: "An item with this URL already exists in the folder.",

  // Empty Slot
  emptySlotTitle: (slot: number) => `Slot ${slot} is Empty`,
  emptySlotDesc: "Press Enter to create a folder for this shortcut slot.",
  createSlotFolder: (slot: number) => `Create Folder in Slot ${slot}`,

  // Feature 6: Backup & Restore
  exportBackup: "Export Backup to Clipboard",
  exportSuccessTitle: "Backup Copied to Clipboard",
  exportSuccessMessage: (count: number) =>
    `Copied ${count} ${count === 1 ? "folder" : "folders"} to the clipboard.`,
  importJsonField: "Backup JSON Data",
  importJsonPlaceholder:
    'Paste JSON here (e.g. [{"name": "Utilities", "apps": [...]}])...',
  importMode: "Import Mode",
  importModeMerge: "Merge (Add missing folders and apps)",
  importModeReplace: "Replace (Overwrite all current folders)",
  importSubmit: "Restore Folders",
  importSuccessTitle: "Backup Restored",
  importSuccessMessage: (count: number, resetBrowserCount = 0) => {
    const base = `Successfully restored ${count} ${count === 1 ? "folder" : "folders"}.`;
    if (resetBrowserCount <= 0) return base;
    return `${base} ${resetBrowserCount} ${resetBrowserCount === 1 ? "link was" : "links were"} reset to the default browser because the saved browser was not found.`;
  },
  importErrorInvalidJson: "Invalid backup JSON format. Please check your data.",
  resetFoldersAction: "Reset All Folders to Default",
  resetFoldersConfirmTitle: "Reset All Folders to Default?",
  resetFoldersConfirmMessage: `This replaces your folders with the default examples. None of your installed ${OS_APPS_NAME} or files will be touched.`,
  resetFoldersSuccessToast: "Folders reset to default",

  // Seed Data
  seedUtilities: "Utilities",
  seedCustomIconFolder: "Change Folder Icons",

  // Shortcut Badges (⌘1–⌘9 on macOS, Ctrl+1–9 on Windows)
  quickSlotBadge: (n: number) => (IS_WINDOWS ? `Ctrl+${n}` : `⌘${n}`),
  showShortcutHintsAction: `Show ${SHORTCUT_RANGE_LABEL} Shortcut Badges`,
  hideShortcutHintsAction: `Hide ${SHORTCUT_RANGE_LABEL} Shortcut Badges`,
  shortcutHintsEnabledToast: `Showing ${SHORTCUT_RANGE_LABEL} shortcuts`,
  shortcutHintsDisabledToast: `Hid ${SHORTCUT_RANGE_LABEL} shortcuts`,

  // Snapshot Running Apps (#1)
  createFromRunningApps: "New Folder from Running Apps",
  createFromRunningTitle: "Snapshot Running Apps",
  runningAppsFieldTitle: "Running Apps",
  runningAppsFieldDesc: "Deselect any apps you don't want to include.",
  noRunningAppsToSnapshot: "No running apps found to save.",
  createFromRunningPlaceholder: "e.g. Current Workspace",

  // Exclude from Launch All (#2)
  excludeFromLaunchAllAction: "Exclude from Open All",
  includeInLaunchAllAction: "Include in Open All",
  excludeFromLaunchAllCheckbox: 'Exclude from "Open All Apps in Folder"',
  excludedFromLaunchAllTooltip: "Excluded from Open All",
  excludedFromLaunchAllToast: (name: string) =>
    `"${name}" excluded from Open All`,
  includedInLaunchAllToast: (name: string) => `"${name}" included in Open All`,
  allItemsExcludedFromLaunchAll:
    "All items in this folder are excluded from Open All.",

  // Browser Picker & URL Auto-Fill (#5)
  openWithBrowserTitle: "Open With Browser",
  defaultBrowserOption: "System Default Browser",
  openWithBrowserDesc:
    "Choose a specific browser to open this URL, or leave as System Default.",
  urlAutoFilledToast: "URL loaded from clipboard",

  // Item Search Keywords (#6)
  itemKeywordsTitle: "Search Keywords",
  itemKeywordsPlaceholder: "e.g. dev, work, docs (comma-separated)",

  // Duplicate Folder (#7)
  duplicateFolder: "Duplicate Folder",
  folderDuplicatedTitle: "Folder Duplicated",
  folderDuplicatedMessage: (name: string) => `Created "${name}".`,

  // View Mode Toggle (#9)
  folderViewModeTitle: "Folder View Style",
  viewModeGrid: "Grid View (Default)",
  viewModeList: "List View (Detailed)",
  switchToListView: "Switch to List View",
  switchToGridView: "Switch to Grid View",
  switchedToListToast: "Switched to List View",
  switchedToGridToast: "Switched to Grid View",

  // File Backup Export / Import (#10)
  exportBackupToFile: "Export Backup to File...",
  exportFileDirTitle: "Destination Folder",
  exportFileNameTitle: "File Name",
  exportFileSubmit: "Save Backup File",
  exportFileSuccessTitle: "Backup Saved",
  exportFileSuccessMessage: (fileName: string) => `Saved to ${fileName}.`,
  exportFileInvalidDir: "Please choose an existing destination folder.",
  importBackupFileOrJson: "Import Backup (File or JSON)",
  importBackupFileDesc:
    "Choose a .json backup file or paste JSON below. File selection takes priority if both are provided.",
  importFileField: "Backup JSON File",
  importFileOrTextRequired:
    "Please select a .json file or paste backup JSON data.",

  // Hardened Validation & Confirmation Strings
  requiredFieldError: "This field is required",
  invalidIconFileError: `Please select a valid image file (${ICON_EXTS_HINT}).`,
  selectAtLeastOneRunningApp: "Select at least one running app to save.",
  excludeFromLaunchAllTitle: "Open All",
  invalidBackupFileNameError:
    "Please enter a valid file name (e.g. app-folders-backup.json).",
  overwriteBackupConfirmTitle: (fileName: string) => `Overwrite "${fileName}"?`,
  overwriteBackupConfirmMessage:
    "A file with this name already exists in the selected folder.",
  overwrite: "Overwrite",
  showInFileManager: `Show in ${FILE_MANAGER_NAME}`,
  importErrorFileTooLarge: "Backup file is too large (maximum 5 MB).",
  importErrorFileUnreadable: "The selected backup file could not be read.",
};
