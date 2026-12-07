import {
  TAG_COLORS,
  archivePresets,
  automation,
  paneLayouts,
  renamePresets,
  convertPresets,
  savedFolderLayouts,
  servers,
} from "./folmatic";

/*
 * Every command of Folmatic's `CommandCatalog` (FolmaticKit/Commands/Commands.swift; Help →
 * Command List in the app), with the app's English titles and default shortcuts. Keep it in
 * step when the app gains commands; ids are spelled exactly as the app spells them.
 *
 * - A command with a small fixed set of arguments is listed once per argument.
 * - `fullCatalog()` adds one entry per item of the user's YAML files for the commands that
 *   take a name: pane layouts, presets, servers, rules, folders with a saved layout.
 * - Left out: the `debug.*` commands (tests), and the commands that only make sense with a
 *   path or name the hub asks for itself — navigate / reveal (`open`, `reveal`), tab.focus
 *   (`tabs`), favorite.open (`fav`), tabset.open (`set`), search.run / search.saved
 *   (`search`, `saved`), tag.show (`tag`); and view.mode, which view.list / icon / column /
 *   gallery already cover.
 */
export interface CatalogEntry {
  id: string;
  title: string;
  category: string;
  args?: Record<string, string>;
  keys?: string;
}

const entry = (
  id: string,
  title: string,
  category: string,
  keys?: string,
  args?: Record<string, string>,
): CatalogEntry => ({
  id,
  title,
  category,
  ...(keys ? { keys } : {}),
  ...(args ? { args } : {}),
});

const SORT_KEYS: [string, string][] = [
  ["name", "Name"],
  ["kind", "Kind"],
  ["dateModified", "Date Modified"],
  ["dateCreated", "Date Created"],
  ["dateAdded", "Date Added"],
  ["size", "Size"],
  ["extension", "Extension"],
  ["tags", "Tags"],
];

const GROUP_KEYS: [string, string][] = [
  ["name", "Name"],
  ["kind", "Kind"],
  ["application", "Application"],
  ["dateModified", "Date Modified"],
  ["dateCreated", "Date Created"],
  ["dateAdded", "Date Added"],
  ["dateLastOpened", "Date Last Opened"],
  ["size", "Size"],
  ["tags", "Tags"],
];

const THEMES: [string, string][] = [
  ["light", "Use the Light Theme"],
  ["dark", "Use the Dark Theme"],
  ["system", "Match the macOS Appearance"],
  ["sun", "Light by Day, Dark at Night"],
];

const GUIDES: [string, string][] = [
  ["main", "Main Window"],
  ["batchRename", "Batch Rename"],
  ["imageConverter", "Image Converter"],
  ["advancedSearch", "Advanced Search"],
  ["automation", "Automation"],
];

const SERVER_TYPES: [string, string][] = [
  ["sftp", "SFTP"],
  ["ftp", "FTP"],
  ["smb", "SMB"],
  ["webdav", "WebDAV"],
  ["s3", "Amazon S3"],
  ["dropbox", "Dropbox"],
  ["oneDrive", "OneDrive"],
  ["googleDrive", "Google Drive"],
  ["box", "Box"],
];

/** collection.run's actions (copy, move and clear have their own commands). */
const COLLECTION_ACTIONS: [string, string][] = [
  ["compress", "Compress"],
  ["share", "Share"],
  ["openAsTab", "Show in New Tab"],
  ["batchRename", "Batch Rename"],
  ["imageConverter", "Image Converter"],
  ["tags", "Tags"],
  ["openWith", "Open With"],
  ["services", "Services"],
  ["openInEditor", "Open in Editor"],
  ["quickLook", "Quick Look"],
  ["copyPaths", "Copy Paths"],
  ["makeAliases", "Make Aliases Here"],
  ["trash", "Move to Trash"],
];

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

export const CATALOG: CatalogEntry[] = [
  entry("app.activate", "Activate Folmatic", "App"),
  entry("app.settings", "Settings…", "App", "cmd+,"),
  entry("app.openConfigFolder", "Open Settings Folder", "App"),
  entry("app.reloadSettings", "Reload Settings", "App", "cmd+opt+r"),
  entry("app.commandList", "Command List", "App", "cmd+shift+/"),
  ...GUIDES.map(([guide, title]) =>
    entry("help.guide", `Show Guide: ${title}`, "App", undefined, { guide }),
  ),
  entry("help.reportProblem", "Report a Problem…", "App"),
  entry(
    "app.toggleDefaultFileBrowser",
    "Use Folmatic as Default File Browser",
    "App",
  ),
  entry("pdf.savePrinted", "Save Printed PDFs", "App"),
  entry("app.checkForUpdates", "Check for Updates…", "App"),
  entry("license.enter", "Enter License Key…", "License"),
  entry("license.buy", "Buy Folmatic", "License"),
  entry("license.manage", "Manage License", "License"),
  entry("license.deactivate", "Deactivate on This Mac…", "License"),

  entry("window.new", "New Window", "Window", "cmd+n"),
  entry("window.close", "Close Window", "Window", "cmd+shift+w"),

  entry("sidebar.toggle", "Show or Hide Left Sidebar", "View", "cmd+ctrl+s"),
  entry(
    "rightSidebar.toggle",
    "Show or Hide Right Sidebar",
    "View",
    "cmd+shift+p",
  ),
  entry("view.list", "View as List", "View", "cmd+1"),
  entry("view.icon", "View as Icons", "View", "cmd+2"),
  entry("view.column", "View as Columns", "View", "cmd+3"),
  entry("view.gallery", "View as Gallery", "View", "cmd+4"),
  entry("view.slideshow", "Start Slideshow", "View", "cmd+opt+y"),
  entry(
    "view.toggleHidden",
    "Show or Hide Hidden Files",
    "View",
    "cmd+shift+.",
  ),
  entry("view.iconSizeUp", "Increase Icon Size", "View", "cmd+="),
  entry("view.iconSizeDown", "Decrease Icon Size", "View", "cmd+-"),
  entry("view.iconPreviews", "Icon Previews: None", "View", undefined, {
    previews: "none",
  }),
  entry(
    "view.iconPreviews",
    "Icon Previews: Images and Videos",
    "View",
    undefined,
    { previews: "media" },
  ),
  entry("view.iconPreviews", "Icon Previews: All Files", "View", undefined, {
    previews: "all",
  }),
  ...SORT_KEYS.map(([key, label]) =>
    entry("sort.by", `Sort by ${label}`, "View", undefined, { key }),
  ),
  entry(
    "sort.toggleDirection",
    "Reverse Sort Order",
    "View",
    "cmd+opt+shift+r",
  ),
  entry("sort.toggleFoldersFirst", "Keep Folders on Top", "View"),
  entry("group.toggle", "Use Groups", "View", "cmd+ctrl+0"),
  entry("group.by", "Don't Group", "View", undefined, { key: "none" }),
  ...GROUP_KEYS.map(([key, label]) =>
    entry("group.by", `Group by ${label}`, "View", undefined, { key }),
  ),
  entry("group.order", "Sort Groups Ascending", "View", undefined, {
    order: "ascending",
  }),
  entry("group.order", "Sort Groups Descending", "View", undefined, {
    order: "descending",
  }),
  ...(
    [
      ["relative", "Relative"],
      ["day", "Day"],
      ["week", "Week"],
      ["month", "Month"],
      ["year", "Year"],
    ] as const
  ).map(([dates, label]) =>
    entry("group.dates", `Date Groups: ${label}`, "View", undefined, { dates }),
  ),
  entry("group.sizes", "Size Groups: Detailed", "View", undefined, {
    sizes: "detailed",
  }),
  entry("group.sizes", "Size Groups: Broad", "View", undefined, {
    sizes: "broad",
  }),
  entry(
    "folder.toggleSizes",
    "Calculate All Folder Sizes",
    "View",
    "cmd+opt+s",
  ),
  entry("view.darkTheme", "Switch Between Light and Dark Theme", "View"),
  ...THEMES.map(([theme, title]) =>
    entry("view.darkTheme", title, "View", undefined, { theme }),
  ),

  entry("tab.new", "New Tab", "Tabs", "cmd+t"),
  entry("tab.close", "Close Tab", "Tabs", "cmd+w"),
  entry("tab.next", "Show Next Tab", "Tabs", "cmd+shift+]"),
  entry("tab.previous", "Show Previous Tab", "Tabs", "cmd+shift+["),
  entry("tab.duplicate", "Duplicate Tab", "Tabs"),
  entry("tab.closeOthers", "Close Other Tabs", "Tabs", "ctrl+q"),
  ...range(9).map((n) =>
    entry("tab.select", `Go to Tab ${n}`, "Tabs", undefined, { index: `${n}` }),
  ),

  entry("pane.toggleDual", "Turn Multiple Panes On or Off", "Panes", "cmd+u"),
  entry("pane.switch", "Switch to Next Pane", "Panes", "cmd+\\"),
  entry("pane.mirror", "Show Same Folder in Other Pane", "Panes", "cmd+opt+\\"),
  ...range(4).map((n) =>
    entry("pane.select", `Go to Pane ${n}`, "Panes", undefined, {
      index: `${n}`,
    }),
  ),

  entry("nav.back", "Back", "Go", "cmd+["),
  entry("nav.forward", "Forward", "Go", "cmd+]"),
  entry("nav.up", "Enclosing Folder", "Go", "cmd+up"),
  entry("nav.home", "Home", "Go", "cmd+shift+h"),
  entry("nav.goTo", "Go to Folder…", "Go", "cmd+l"),

  entry("favorite.add", "Add to Favorites", "Favorites", "cmd+d"),
  entry("favorite.remove", "Remove from Favorites", "Favorites"),

  entry("collection.add", "Add to Collection", "Collection", "cmd+shift+a"),
  entry("collection.copyHere", "Copy Collection Here", "Collection"),
  entry("collection.moveHere", "Move Collection Here", "Collection"),
  entry("collection.clear", "Clear Collection", "Collection"),
  entry("collection.toggle", "Show or Hide Collection", "Collection"),
  entry("collection.collapse", "Collapse or Expand Collection", "Collection"),
  ...COLLECTION_ACTIONS.map(([action, title]) =>
    entry("collection.run", `Collection: ${title}`, "Collection", undefined, {
      action,
    }),
  ),

  entry("layout.edit", "Define Layout for This Folder…", "Layout"),
  entry("layout.saveAsGlobal", "Save as Default Layout", "Layout"),
  entry("layout.saveFolder", "Save Layout for This Folder Only", "Layout"),
  entry(
    "layout.saveFolderAndSubfolders",
    "Save Layout for This Folder and Its Subfolders",
    "Layout",
  ),
  entry("layout.revert", "Revert to Saved Layout", "Layout"),
  entry("layout.applyToSubfolders", "Apply Layout to Subfolders", "Layout"),
  entry("layout.resetFolder", "Remove This Folder's Saved Layout", "Layout"),
  entry("layout.reveal", "Edit layouts.yaml…", "Layout"),

  entry("folder.new", "New Folder", "File", "cmd+shift+n"),
  entry("file.new", "New File", "File", "cmd+opt+n"),
  entry(
    "file.newFromTemplate",
    "New File from Template…",
    "File",
    "cmd+ctrl+opt+n",
  ),
  entry("file.open", "Open", "File", "cmd+o"),
  entry("file.openInEditor", "Open in Editor", "File", "cmd+e"),
  entry("file.openInNewTab", "Open in New Tab", "File", "cmd+opt+o"),
  entry("file.rename", "Rename", "File", "fn+return"),
  entry("file.duplicate", "Duplicate", "File", "cmd+shift+d"),
  entry("file.batchRename", "Batch Rename…", "File", "cmd+shift+r"),
  entry("file.imageConverter", "Image Converter…", "File", "cmd+shift+c"),
  entry("file.makeAlias", "Make Alias", "File", "cmd+ctrl+a"),
  entry("file.compress", "Compress", "File"),
  entry(
    "file.compressWithOptions",
    "Compress with Options…",
    "File",
    "cmd+ctrl+opt+c",
  ),
  entry("file.extract", "Extract", "File"),
  entry(
    "file.extractWithOptions",
    "Extract with Options…",
    "File",
    "cmd+ctrl+opt+x",
  ),
  entry("file.putBack", "Put Back", "File"),
  entry("file.trash", "Move to Trash", "File", "cmd+delete"),
  entry(
    "file.deleteImmediately",
    "Delete Immediately…",
    "File",
    "cmd+opt+delete",
  ),
  entry("file.getInfo", "Get Info", "File", "cmd+i"),
  entry("file.quickLook", "Quick Look", "File", "space"),
  entry("file.copyPath", "Copy Path", "File", "cmd+opt+c"),
  entry("selection.invert", "Invert Selection", "File", "cmd+shift+i"),
  entry("file.paste", "Paste", "File"),
  entry("file.pasteMove", "Move Items Here", "File", "cmd+opt+v"),
  entry("file.copyToOtherPane", "Copy to Other Pane", "File", "f5"),
  entry("file.moveToOtherPane", "Move to Other Pane", "File", "f6"),
  entry(
    "file.showInEnclosingFolder",
    "Show in Enclosing Folder",
    "File",
    "cmd+r",
  ),
  entry("terminal.open", "Open in Terminal", "File", "cmd+opt+t"),
  entry("folder.calculateSize", "Calculate Size", "File", "cmd+shift+s"),

  ...TAG_COLORS.map((color, i) =>
    entry("tag.toggle", `Add or Remove ${color} Tag`, "Tags", `ctrl+${i + 1}`, {
      color: color.toLowerCase(),
    }),
  ),
  entry("tag.clear", "Remove All Tags", "Tags", "ctrl+0"),

  entry("tabset.save", "Save Tabs as Set…", "Tab Sets", "cmd+opt+shift+s"),

  entry("server.connect", "Connect to Server…", "Servers", "cmd+k"),
  entry("server.disconnect", "Disconnect from Server", "Servers"),
  entry("server.add", "Add Server…", "Servers"),
  ...SERVER_TYPES.map(([type, title]) =>
    entry("server.add", `Add ${title} Server…`, "Servers", undefined, { type }),
  ),
  entry("transfers.toggle", "Show or Hide Transfer Queue", "Servers"),

  entry("filter.focus", "Filter Current Folder", "Search", "cmd+opt+f"),
  entry("filter.clear", "Clear Filter", "Search"),
  entry(
    "search.toolbar",
    "Search Current Folder and Subfolders",
    "Search",
    "cmd+shift+f",
  ),
  entry("search.advanced", "Advanced Search…", "Search", "cmd+f"),

  entry("automation.open", "Automation…", "Automation"),
  entry("automation.run", "Run Rules Now", "Automation"),
  entry("automation.toggle", "Turn Automatic Rules On or Off", "Automation"),
  entry("automation.newRule", "New Rule for This Folder…", "Automation"),
];

/** CATALOG plus one entry per item of the user's YAML files, read now. */
export function fullCatalog(): CatalogEntry[] {
  const dynamic: CatalogEntry[] = [
    ...paneLayouts().map(({ name }) =>
      entry("pane.layout", `Pane Layout: ${name}`, "Panes", undefined, {
        layout: name,
      }),
    ),
    ...renamePresets().flatMap(({ name }) => [
      entry("file.renameWith", `Rename with “${name}”`, "File", undefined, {
        preset: name,
      }),
      entry(
        "file.batchRename",
        `Batch Rename with “${name}”…`,
        "File",
        undefined,
        {
          preset: name,
        },
      ),
    ]),
    ...convertPresets().flatMap(({ name }) => [
      entry("file.convertWith", `Convert with “${name}”`, "File", undefined, {
        preset: name,
      }),
      entry(
        "file.imageConverter",
        `Open Image Converter with “${name}”…`,
        "File",
        undefined,
        {
          preset: name,
        },
      ),
    ]),
    ...archivePresets("compress").map(({ name }) =>
      entry("file.compressWith", `Compress with “${name}”`, "File", undefined, {
        preset: name,
      }),
    ),
    ...archivePresets("extract").map(({ name }) =>
      entry("file.extractWith", `Extract with “${name}”`, "File", undefined, {
        preset: name,
      }),
    ),
    ...savedFolderLayouts().map((path) =>
      entry(
        "layout.applyFrom",
        `Apply the Saved Layout of ${path}`,
        "Layout",
        undefined,
        {
          path,
        },
      ),
    ),
    ...servers().flatMap(({ name }) => [
      entry("server.connect", `Connect to “${name}”`, "Servers", undefined, {
        name,
      }),
      entry(
        "server.disconnect",
        `Disconnect from “${name}”`,
        "Servers",
        undefined,
        { name },
      ),
    ]),
    ...automation().rules.flatMap(({ name }) => [
      entry(
        "automation.run",
        `Run Rule “${name}” Now`,
        "Automation",
        undefined,
        { rule: name },
      ),
      entry(
        "automation.open",
        `Edit Rule “${name}”…`,
        "Automation",
        undefined,
        { rule: name },
      ),
    ]),
  ];
  // Each dynamic entry goes after the last entry of its command (else of its category), so
  // categories keep their order and a command's entries stay together.
  const out = [...CATALOG];
  for (const item of dynamic) {
    let sameId = -1;
    let sameCategory = -1;
    out.forEach((e, i) => {
      if (e.id === item.id) sameId = i;
      if (e.category === item.category) sameCategory = i;
    });
    const at = sameId >= 0 ? sameId : sameCategory;
    out.splice(at < 0 ? out.length : at + 1, 0, item);
  }
  return out;
}

const MODIFIER_SYMBOLS: [string, string][] = [
  ["ctrl", "⌃"],
  ["opt", "⌥"],
  ["shift", "⇧"],
  ["cmd", "⌘"],
];

const KEY_SYMBOLS: Record<string, string> = {
  return: "↵",
  tab: "⇥",
  delete: "⌫",
  up: "↑",
  down: "↓",
  space: "Space",
};

/** `cmd+shift+n` → `⇧⌘N`, in macOS modifier order. */
export function formatChord(chord: string): string {
  const parts = chord.split("+");
  const key = parts.pop() ?? "";
  const mods = MODIFIER_SYMBOLS.filter(([name]) => parts.includes(name))
    .map(([, symbol]) => symbol)
    .join("");
  const fn = parts.includes("fn") ? "fn " : "";
  return fn + mods + (KEY_SYMBOLS[key] ?? key.toUpperCase());
}

/** `sort.by key=size` → id plus arguments. */
export function parseTyped(text: string) {
  const [id = "", ...pairs] = text.trim().split(/\s+/);
  const args = Object.fromEntries(
    pairs.map((pair) => {
      const at = pair.indexOf("=");
      return at < 0 ? [pair, "1"] : [pair.slice(0, at), pair.slice(at + 1)];
    }),
  );
  return { id, args };
}

/** Text that looks like a command id (`view.icon`, `sort.by key=size`). */
export const looksLikeCommandId = (id: string) =>
  /^[a-z]+(\.[A-Za-z]+)+$/.test(id);

export const catalogArgs = (entry: CatalogEntry) =>
  Object.entries(entry.args ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
