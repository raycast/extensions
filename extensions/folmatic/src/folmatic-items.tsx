import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { useExec } from "@raycast/utils";
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { useMemo, useState } from "react";
import { downloadsFolder, recentDownloads } from "./downloads";
import { expandTilde, sanitizeForSpotlight, tildify } from "./paths";
import {
  CatalogEntry,
  catalogArgs,
  formatChord,
  fullCatalog,
  looksLikeCommandId,
  parseTyped,
} from "./folmatic-catalog";
import { FileActions, FolderActions, PathActions } from "./folmatic-actions";
import {
  DEFAULT_CONFIG_DIR,
  NewFileTemplate,
  StateWindow,
  TAG_COLORS,
  appConfig,
  appState,
  configDir,
  currentFolder,
  favorites,
  openInFolmatic,
  revealInFolmatic,
  runFolmaticCommand,
  savedSearches,
  tabSets,
} from "./folmatic";

/*
 * List items for the Folmatic hub's list features. The hub turns Raycast's
 * filtering off, so each takes a `filter`: the text typed after the feature name.
 */

/** Every word of `filter` appears in one of `fields` (case-insensitive). */
export function matches(filter: string, ...fields: (string | undefined)[]) {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fields.filter(Boolean).join(" ").toLowerCase();
  return words.every((word) => haystack.includes(word));
}

const fileIcon = (path: string) =>
  existsSync(path) ? { fileIcon: path } : Icon.QuestionMarkCircle;

// MARK: Favorites

export function FavoriteItems({ filter }: { filter: string }) {
  const items = favorites().filter((fav) =>
    matches(filter, fav.name, fav.path, fav.group),
  );
  return (
    <>
      <List.EmptyView
        title="No favorites"
        description={`Add folders with ⌘D in Folmatic or "addfav" — ${join(configDir(), "favorites.yaml")}`}
      />
      {items.map((fav) => {
        const path = expandTilde(fav.path);
        return (
          <List.Item
            key={`${fav.name}\u0000${fav.path}`}
            title={fav.name}
            subtitle={fav.path}
            keywords={[fav.path, ...(fav.group ? [fav.group] : [])]}
            icon={fileIcon(path)}
            accessories={fav.group ? [{ tag: fav.group }] : []}
            actions={
              <ActionPanel>
                <FolderActions path={path} />
              </ActionPanel>
            }
          />
        );
      })}
    </>
  );
}

// MARK: Recent folders

export function RecentItems({ filter }: { filter: string }) {
  const state = appState();
  const open = new Set((state.windows ?? []).flatMap((w) => w.panes.flat()));
  const folders = [
    ...new Set([
      ...(state.currentFolder ? [state.currentFolder] : []),
      ...(state.recents ?? []),
    ]),
  ].filter((folder) => matches(filter, folder));
  return (
    <>
      <List.EmptyView
        title="No recent folders"
        description="Browse some folders in Folmatic first."
      />
      {folders.map((folder) => {
        const path = expandTilde(folder);
        const isOpen = open.has(folder);
        const tag =
          folder === state.currentFolder
            ? "current"
            : isOpen
              ? "open"
              : undefined;
        return (
          <List.Item
            key={folder}
            title={folder}
            icon={fileIcon(path)}
            accessories={tag ? [{ tag }] : []}
            actions={
              <ActionPanel>
                <FolderActions path={path} switchToTab={isOpen} />
              </ActionPanel>
            }
          />
        );
      })}
    </>
  );
}

// MARK: Open tabs

function paneTitle(window: StateWindow, index: number, pane: number) {
  const name = window.tabSet
    ? `Window ${index + 1} · ${window.tabSet}`
    : `Window ${index + 1}`;
  if (window.panes.length < 2) return name;
  return `${name} · ${pane === 0 ? "Left" : "Right"} Pane`;
}

export function OpenTabItems({ filter }: { filter: string }) {
  const state = appState();
  const windows = state.windows ?? [];
  return (
    <>
      <List.EmptyView
        title="No open tabs"
        description="Folmatic isn't running, or hasn't written state.yaml yet."
      />
      {windows.map((window, w) =>
        window.panes.map((tabs, p) => {
          const shown = tabs
            .map((tab, t) => ({ tab, t }))
            .filter(({ tab }) => matches(filter, tab, window.tabSet));
          if (shown.length === 0) return null;
          return (
            <List.Section
              key={`${w}-${p}`}
              title={paneTitle(window, w, p)}
              subtitle={`${tabs.length} tab${tabs.length === 1 ? "" : "s"}`}
            >
              {shown.map(({ tab, t }) => {
                const path = expandTilde(tab);
                const isActiveTab = window.activeTabs[p] === t;
                const isFocused = isActiveTab && window.activePane === p;
                return (
                  <List.Item
                    key={`${w}-${p}-${t}`}
                    title={basename(tab) || tab}
                    subtitle={dirname(tab)}
                    keywords={[tab]}
                    icon={{ fileIcon: path }}
                    accessories={[
                      ...(tab === state.currentFolder && isFocused
                        ? [{ tag: "current" }]
                        : []),
                      ...(isActiveTab && !isFocused
                        ? [{ text: "front tab" }]
                        : []),
                    ]}
                    actions={
                      <ActionPanel>
                        <FolderActions
                          path={path}
                          switchToTab
                          tab={{ window: w, pane: p, tab: t }}
                        />
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          );
        }),
      )}
    </>
  );
}

// MARK: Selection

export function SelectionItems({ filter }: { filter: string }) {
  const state = appState();
  const paths = (state.selection ?? [])
    .map(expandTilde)
    .filter(existsSync)
    .filter((path) => matches(filter, basename(path)));
  return (
    <>
      <List.EmptyView
        icon={Icon.Finder}
        title="Nothing selected in Folmatic"
        description={
          state.currentFolder
            ? `Select items in ${state.currentFolder} first.`
            : "Open Folmatic and select some items first."
        }
      />
      {paths.map((path) => (
        <List.Item
          key={path}
          title={basename(path)}
          subtitle={tildify(dirname(path))}
          icon={{ fileIcon: path }}
          quickLook={{ path }}
          actions={
            <ActionPanel>
              <PathActions path={path} />
              {paths.length > 1 && (
                <ActionPanel.Section title={`All ${paths.length} Items`}>
                  <Action.CopyToClipboard
                    title="Copy All Paths"
                    content={paths.join("\n")}
                    shortcut={Keyboard.Shortcut.Common.CopyName}
                  />
                  <Action.CopyToClipboard
                    title="Copy All Paths (Quoted)"
                    content={paths.map((p) => JSON.stringify(p)).join(" ")}
                  />
                </ActionPanel.Section>
              )}
            </ActionPanel>
          }
        />
      ))}
    </>
  );
}

// MARK: Tab sets

function paneMarkdown(title: string, paths: string[]): string[] {
  return paths.length
    ? [`**${title}**`, ...paths.map((p) => `- \`${p}\``), ""]
    : [];
}

export function TabSetItems({ filter }: { filter: string }) {
  const sets = tabSets().filter((set) => matches(filter, set.name));
  return (
    <>
      <List.EmptyView
        title="No tab sets"
        description="In Folmatic: Tab Sets → Save Tabs as Set…, or edit tabsets.yaml"
      />
      {sets.map((set) => {
        const left = set.left ?? set.tabs ?? [];
        const right = set.right ?? [];
        const markdown = [
          `### ${set.name}`,
          ...paneMarkdown(right.length ? "Left pane" : "Tabs", left),
          ...paneMarkdown("Right pane", right),
        ].join("\n");
        return (
          <List.Item
            key={set.name}
            title={set.name}
            icon={right.length ? Icon.Sidebar : Icon.AppWindowGrid2x2}
            accessories={[{ text: `${left.length + right.length} tabs` }]}
            detail={<List.Item.Detail markdown={markdown} />}
            actions={
              <ActionPanel>
                <Action
                  title="Open Tab Set"
                  icon={Icon.ArrowRight}
                  onAction={() => openInFolmatic("tabset", { name: set.name })}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </>
  );
}

// MARK: Saved searches

export function SavedSearchItems({ filter }: { filter: string }) {
  const searches = savedSearches().filter((search) =>
    matches(filter, search.name),
  );
  return (
    <>
      <List.EmptyView
        title="No saved searches"
        description="Use Advanced Search (⌘F) → Save… in Folmatic."
      />
      {searches.map((search) => (
        <List.Item
          key={search.name}
          title={search.name}
          subtitle={(search.scopes ?? ["~"])
            .map((scope) => (scope === "@computer" ? "Entire Disk" : scope))
            .join(", ")}
          icon={Icon.MagnifyingGlass}
          accessories={[
            {
              text: (search.all ?? [])
                .map((c) => [c.field, c.op, c.value].filter(Boolean).join(" "))
                .join(" AND "),
            },
          ]}
          actions={
            <ActionPanel>
              <Action
                title="Run Search"
                icon={Icon.MagnifyingGlass}
                onAction={() =>
                  openInFolmatic("saved-search", { name: search.name })
                }
              />
            </ActionPanel>
          }
        />
      ))}
    </>
  );
}

// MARK: Downloads

function formatSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value.toFixed(unit === 0 || value >= 10 ? 0 : 1)} ${units[unit]}`;
}

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function DownloadItems({ filter }: { filter: string }) {
  const folder = downloadsFolder();
  const [attempt, setAttempt] = useState(0);
  const { all, error } = useMemo(() => {
    try {
      return { all: recentDownloads(), error: undefined };
    } catch (error) {
      return { all: [], error };
    }
  }, [attempt]);
  const items = all.filter((item) => matches(filter, item.name));
  return (
    <>
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't read the Downloads folder"
          description={`${tildify(folder)}: ${errorText(error)}`}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={() => setAttempt((n) => n + 1)}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Download}
          title="No downloads"
          description={`Nothing in ${tildify(folder)}`}
        />
      )}
      {items.map((item) => (
        <List.Item
          key={item.path}
          title={item.name}
          icon={{ fileIcon: item.path }}
          quickLook={{ path: item.path }}
          accessories={[
            ...(item.isDirectory ? [] : [{ text: formatSize(item.size) }]),
            { date: item.added, tooltip: item.added.toLocaleString() },
          ]}
          actions={
            <ActionPanel>
              {item.isDirectory ? (
                <FolderActions path={item.path} />
              ) : (
                <FileActions path={item.path} revealFirst />
              )}
              <ActionPanel.Section>
                <Action.CopyToClipboard
                  title="Copy File"
                  content={{ file: item.path }}
                  shortcut={{ modifiers: ["cmd", "opt", "shift"], key: "c" }}
                />
                <Action.Trash
                  paths={item.path}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </>
  );
}

// MARK: Tags

const TINTS: Record<string, Color> = {
  red: Color.Red,
  orange: Color.Orange,
  yellow: Color.Yellow,
  green: Color.Green,
  blue: Color.Blue,
  purple: Color.Purple,
  gray: Color.SecondaryText,
};

export interface Tag {
  /** Name as Finder stores it, e.g. "Red" or "Project". */
  name: string;
  /** Color key for the app's `color` argument, for the seven color tags. */
  color?: string;
}

function toTag(entry: string): Tag {
  const color = TAG_COLORS.find(
    (c) =>
      c.toLowerCase() === entry.toLowerCase() ||
      (c === "Gray" && entry.toLowerCase() === "grey"),
  );
  return color ? { name: color, color: color.toLowerCase() } : { name: entry };
}

/** Arguments for tag.show / tag.toggle: colors by key, other tags by name. */
export const tagArgs = (tag: Tag) =>
  tag.color ? { color: tag.color } : { name: tag.name };

/** Sidebar tags from config.yaml first, then the remaining color tags. */
export function allTags() {
  const general = appConfig().general ?? {};
  const sidebar = (general.sidebarTags ?? []).map(toTag);
  const shown = new Set(sidebar.map((t) => t.name.toLowerCase()));
  const others = TAG_COLORS.filter((c) => !shown.has(c.toLowerCase())).map(
    toTag,
  );
  return {
    sidebar,
    others,
    root: expandTilde(general.tagSearchFolder?.trim() || "~"),
  };
}

function TaggedFiles({ tag, root }: { tag: Tag; root: string }) {
  const { isLoading, data, error, revalidate } = useExec("/usr/bin/mdfind", [
    "-onlyin",
    root,
    `kMDItemUserTags == "${sanitizeForSpotlight(tag.name)}"c`,
  ]);
  const paths = (data ?? "").split("\n").filter(Boolean).slice(0, 300);
  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Tagged ${tag.name}`}
      searchBarPlaceholder="Filter tagged items"
    >
      {!isLoading &&
        (error ? (
          <List.EmptyView
            icon={Icon.Warning}
            title="Couldn't search for tagged items"
            description={errorText(error)}
            actions={
              <ActionPanel>
                <Action
                  title="Try Again"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        ) : (
          <List.EmptyView
            icon={Icon.Tag}
            title={`Nothing tagged ${tag.name}`}
            description={`Searched ${tildify(root)} with Spotlight`}
          />
        ))}
      {paths.map((path) => (
        <List.Item
          key={path}
          title={basename(path)}
          subtitle={tildify(dirname(path))}
          icon={{ fileIcon: path }}
          quickLook={{ path }}
          actions={
            <ActionPanel>
              <PathActions path={path} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function TagItem({ tag, root }: { tag: Tag; root: string }) {
  return (
    <List.Item
      title={tag.name}
      icon={{
        source: tag.color ? Icon.CircleFilled : Icon.Tag,
        tintColor: tag.color ? TINTS[tag.color] : undefined,
      }}
      actions={
        <ActionPanel>
          <Action
            title="Show Tagged Items in Folmatic"
            icon={Icon.Finder}
            onAction={() => runFolmaticCommand("tag.show", tagArgs(tag))}
          />
          <Action.Push
            title="List Tagged Items Here"
            icon={Icon.List}
            target={<TaggedFiles tag={tag} root={root} />}
          />
          <Action
            title="Toggle Tag on Folmatic Selection"
            icon={Icon.Tag}
            shortcut={{ modifiers: ["opt"], key: "return" }}
            onAction={() => runFolmaticCommand("tag.toggle", tagArgs(tag))}
          />
        </ActionPanel>
      }
    />
  );
}

export function TagItems({ filter }: { filter: string }) {
  const { sidebar, others, root } = useMemo(allTags, []);
  const keep = (tag: Tag) => matches(filter, tag.name);
  return (
    <>
      {sidebar.some(keep) && (
        <List.Section title="Sidebar">
          {sidebar.filter(keep).map((tag) => (
            <TagItem key={tag.name} tag={tag} root={root} />
          ))}
        </List.Section>
      )}
      <List.Section title="Colors">
        {others.filter(keep).map((tag) => (
          <TagItem key={tag.name} tag={tag} root={root} />
        ))}
      </List.Section>
    </>
  );
}

// MARK: New file templates

/** Mirrors the app's fallback when config.yaml has no templates. */
const FALLBACK_TEMPLATES: NewFileTemplate[] = [
  { name: "Text", filename: "untitled.txt" },
];

export function newFileTemplates(): NewFileTemplate[] {
  const configured = appConfig().newFileTemplates ?? [];
  return configured.length > 0 ? configured : FALLBACK_TEMPLATES;
}

export function TemplateItems({ filter }: { filter: string }) {
  const templates = newFileTemplates();
  return (
    <>
      <List.Section
        title="Templates"
        subtitle={
          currentFolder() ? `in ${tildify(currentFolder() ?? "")}` : undefined
        }
      >
        {templates
          .map((template, i) => ({ template, i }))
          .filter(({ template }) =>
            matches(filter, template.name, template.filename),
          )
          .map(({ template, i }) => (
            <List.Item
              key={template.name}
              title={template.name}
              subtitle={template.filename}
              icon={template.executable ? Icon.Terminal : Icon.Document}
              accessories={[
                ...(i === 0 ? [{ tag: "default" }] : []),
                ...(template.executable ? [{ text: "executable" }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Create in Folmatic"
                    icon={Icon.NewDocument}
                    onAction={() =>
                      runFolmaticCommand("file.new", {
                        template: template.name,
                      })
                    }
                  />
                  <Action
                    title="Edit Templates"
                    icon={Icon.Gear}
                    onAction={() =>
                      runFolmaticCommand("app.settings", { tab: "templates" })
                    }
                  />
                </ActionPanel>
              }
            />
          ))}
      </List.Section>
      {matches(filter, "new folder") && (
        <List.Section title="Folder">
          <List.Item
            title="New Folder"
            icon={Icon.NewFolder}
            actions={
              <ActionPanel>
                <Action
                  title="Create in Folmatic"
                  icon={Icon.NewFolder}
                  onAction={() => runFolmaticCommand("folder.new")}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
    </>
  );
}

// MARK: Settings

/** Folmatic's Settings sections (`SettingsTab` in App/UI/SettingsWindow.swift). */
export const SETTINGS_SECTIONS: { tab: string; title: string; icon: Icon }[] = [
  { tab: "general", title: "General", icon: Icon.Gear },
  { tab: "license", title: "License & Updates", icon: Icon.Checkmark },
  { tab: "appearance", title: "Appearance", icon: Icon.Brush },
  { tab: "icons", title: "Icons", icon: Icon.Image },
  { tab: "window", title: "Window", icon: Icon.AppWindow },
  { tab: "toolbar", title: "Toolbar & Menus", icon: Icon.Layers },
  { tab: "layout", title: "Layouts", icon: Icon.AppWindowList },
  { tab: "favorites", title: "Left Sidebar", icon: Icon.Sidebar },
  {
    tab: "rightSidebar",
    title: "Right Sidebar",
    icon: Icon.AppWindowSidebarRight,
  },
  { tab: "tabSets", title: "Tab Sets", icon: Icon.AppWindowGrid2x2 },
  { tab: "gallery", title: "Gallery & Slideshow", icon: Icon.Image },
  { tab: "fileOperations", title: "File Operations", icon: Icon.CopyClipboard },
  { tab: "search", title: "Search", icon: Icon.MagnifyingGlass },
  { tab: "archives", title: "Compress & Extract", icon: Icon.Box },
  { tab: "rename", title: "Batch Rename", icon: Icon.Text },
  { tab: "convert", title: "Image Converter", icon: Icon.Image },
  { tab: "automation", title: "Automation", icon: Icon.Wand },
  { tab: "templates", title: "New File Templates", icon: Icon.NewDocument },
  { tab: "servers", title: "Servers", icon: Icon.Globe },
  { tab: "apps", title: "Terminal & Editor", icon: Icon.Terminal },
  { tab: "printing", title: "Print to PDF", icon: Icon.Print },
  { tab: "keyboard", title: "Keyboard Shortcuts", icon: Icon.Keyboard },
  { tab: "commands", title: "Commands", icon: Icon.List },
  { tab: "files", title: "Settings Files", icon: Icon.Document },
];

/** `query` filters the sections and offers a settings search for the same text. */
export function SettingsItems({ query }: { query: string }) {
  const sections = SETTINGS_SECTIONS.filter((s) =>
    matches(query, s.title, s.tab),
  );
  return (
    <>
      {query && (
        <List.Section title="Search">
          <List.Item
            title={`Search Settings for “${query}”`}
            icon={Icon.MagnifyingGlass}
            keywords={[query]}
            actions={
              <ActionPanel>
                <Action
                  title="Search in Folmatic Settings"
                  icon={Icon.MagnifyingGlass}
                  onAction={() =>
                    runFolmaticCommand("app.settings", { search: query })
                  }
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title="Sections">
        {sections.map((section) => (
          <List.Item
            key={section.tab}
            title={section.title}
            icon={section.icon}
            actions={
              <ActionPanel>
                <Action
                  title="Open in Folmatic Settings"
                  icon={Icon.Gear}
                  onAction={() =>
                    runFolmaticCommand("app.settings", { tab: section.tab })
                  }
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </>
  );
}

// MARK: Config files

const CONFIG_DESCRIPTIONS: Record<string, string> = {
  "config.yaml":
    "General, appearance, pane layouts, templates, archive presets, Collection, Print to PDF",
  "keybindings.yaml": "Keyboard shortcuts",
  "layouts.yaml": "Global and per-folder layouts",
  "favorites.yaml": "Sidebar favorites",
  "tabsets.yaml": "Tab sets",
  "searches.yaml": "Saved advanced searches",
  "renames.yaml": "Batch Rename settings and presets",
  "converts.yaml": "Image Converter settings and presets",
  "servers.yaml": "Servers and cloud accounts",
  "automation.yaml": "Automation rules",
  "state.yaml": "Written by the app — don't edit",
  "location.yaml": "Where the config folder lives",
};

interface ConfigFile {
  path: string;
  name: string;
  modified: Date;
}

function listConfigFiles(): ConfigFile[] {
  const dir = configDir();
  const files: ConfigFile[] = [];
  const add = (path: string, name: string) => {
    try {
      files.push({ path, name, modified: statSync(path).mtime });
    } catch {
      // Not written yet.
    }
  };
  try {
    for (const name of readdirSync(dir).sort()) {
      if (name.endsWith(".yaml")) add(join(dir, name), name);
    }
  } catch {
    // Missing config folder: the empty view explains.
  }
  // location.yaml always stays in the default folder, even when the config moved.
  if (dir !== DEFAULT_CONFIG_DIR)
    add(join(DEFAULT_CONFIG_DIR, "location.yaml"), "location.yaml");
  return files;
}

export function ConfigFileItems({ filter }: { filter: string }) {
  const dir = configDir();
  const files = useMemo(listConfigFiles, []).filter((file) =>
    matches(filter, file.name, CONFIG_DESCRIPTIONS[file.name]),
  );
  return (
    <>
      <List.EmptyView
        icon={Icon.Document}
        title="No settings files"
        description={`Nothing in ${tildify(dir)} — launch Folmatic once.`}
      />
      {files.map((file) => (
        <List.Item
          key={file.path}
          title={file.name}
          subtitle={CONFIG_DESCRIPTIONS[file.name]}
          icon={{ fileIcon: file.path }}
          quickLook={{ path: file.path }}
          accessories={[{ date: file.modified, tooltip: "Last modified" }]}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action
                  title="Open in Folmatic's Editor"
                  icon={Icon.Pencil}
                  onAction={() =>
                    runFolmaticCommand("file.openInEditor", { path: file.path })
                  }
                />
                <Action.Open title="Open with Default App" target={file.path} />
                <Action
                  title="Reveal in Folmatic"
                  icon={Icon.Eye}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                  onAction={() => revealInFolmatic(file.path)}
                />
                <Action.CopyToClipboard
                  title="Copy Path"
                  content={file.path}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action
                  title="Open Config Folder in Folmatic"
                  icon={Icon.Folder}
                  onAction={() => openInFolmatic("open", { path: dir })}
                />
                <Action
                  title="Reload Settings"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => runFolmaticCommand("app.reloadSettings")}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </>
  );
}

// MARK: Commands

function commandURL(entry: CatalogEntry) {
  const query = Object.entries(entry.args ?? {})
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return `folmatic://command/${entry.id}${query ? `?${query}` : ""}`;
}

/** The catalog, plus a "Run <id>" item when `text` looks like a command id. */
export function CommandItems({ text }: { text: string }) {
  const typed = parseTyped(text);
  const catalog = useMemo(fullCatalog, []);
  const categories = [...new Set(catalog.map((e) => e.category))];
  return (
    <>
      {looksLikeCommandId(typed.id) && (
        <List.Section title="Command ID">
          <List.Item
            title={`Run ${text.trim()}`}
            icon={Icon.Terminal}
            actions={
              <ActionPanel>
                <Action
                  title="Run in Folmatic"
                  icon={Icon.Play}
                  onAction={() => runFolmaticCommand(typed.id, typed.args)}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {categories.map((category) => {
        const entries = catalog.filter(
          (entry) =>
            entry.category === category &&
            matches(text, entry.title, entry.id, category, catalogArgs(entry)),
        );
        if (entries.length === 0) return null;
        return (
          <List.Section key={category} title={category}>
            {entries.map((entry) => {
              const args = catalogArgs(entry);
              return (
                <List.Item
                  key={`${entry.id} ${args}`}
                  title={entry.title}
                  subtitle={args ? `${entry.id} ${args}` : entry.id}
                  keywords={[entry.id, category]}
                  icon={Icon.Bolt}
                  accessories={
                    entry.keys ? [{ tag: formatChord(entry.keys) }] : []
                  }
                  actions={
                    <ActionPanel>
                      <Action
                        title="Run in Folmatic"
                        icon={Icon.Play}
                        onAction={() =>
                          runFolmaticCommand(entry.id, entry.args)
                        }
                      />
                      <Action.CopyToClipboard
                        title="Copy Command ID"
                        content={entry.id}
                      />
                      <Action.CopyToClipboard
                        title="Copy as URL"
                        content={commandURL(entry)}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
    </>
  );
}
