import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchProps,
  List,
} from "@raycast/api";
import { existsSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { tildify } from "./paths";
import { CATALOG, looksLikeCommandId, parseTyped } from "./folmatic-catalog";
import {
  CommandItems,
  ConfigFileItems,
  DownloadItems,
  FavoriteItems,
  OpenTabItems,
  RecentItems,
  SETTINGS_SECTIONS,
  SavedSearchItems,
  SelectionItems,
  SettingsItems,
  TabSetItems,
  TagItems,
  TemplateItems,
  allTags,
  newFileTemplates,
  tagArgs,
} from "./folmatic-items";
import {
  CollectionItems,
  ConvertPresetItems,
  LayoutItems,
  RenamePresetItems,
  RuleItems,
  ServerItems,
} from "./folmatic-app-items";
import {
  addFavoriteFolder,
  advancedSearch,
  copyCurrentFolder,
  openITerm,
  openTerminal,
  openTyped,
  resolveTyped,
  revealFrontmostDocument,
  revealLatestDownload,
  revealTyped,
  searchInFolmatic,
} from "./folmatic-run";
import {
  DOWNLOAD_URL,
  automation,
  convertPresets,
  currentFolder,
  favorites,
  paneLayouts,
  renamePresets,
  servers,
  isDirectory,
  isFolmaticInstalled,
  openInFolmatic,
  runFolmaticCommand,
  savedSearches,
  showInFolmatic,
  tabSets,
} from "./folmatic";

/*
 * One entry point for every Folmatic feature: type a feature name (or alias)
 * and its arguments, e.g. `fav dow`, `open ~/Code`, `search readme in ~/Code`,
 * `cmd view.icon`. Launched with the "input" argument (alias `f` + space), an
 * action runs straight away; list features open filtered.
 */

type Run = () => Promise<unknown>;

interface Feature {
  name: string;
  aliases: string[];
  title: string;
  /** Argument syntax shown in the menu and the search bar. */
  args: string;
  group: "Go" | "Search" | "Do" | "App";
  icon: Icon;
  /** List features: the items for the text after the feature name. */
  list?: (props: { arg: string }) => ReturnType<typeof FavoriteItems>;
  /** List features: the action to run without showing the list (exact name match). */
  exact?: (arg: string) => Run | undefined;
  /** Shows List.Item.Detail (tab sets). */
  detail?: boolean;
  /** Action features: what ↵ does with the argument; undefined when the argument isn't enough yet. */
  run?: (arg: string) => { title: string; run: Run } | undefined;
  /** The argument is a path: offer completions (folders only when `foldersOnly`). */
  completes?: "all" | "folders";
}

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

const where = (arg: string) => tildify(resolveTyped(arg));

const here = () => {
  const folder = currentFolder();
  return folder ? tildify(folder) : "Folmatic's current folder";
};

/** `readme in ~/Code` → query + root (when the part after the last " in " is a folder). */
function parseSearch(arg: string) {
  const at = arg.lastIndexOf(" in ");
  if (at > 0) {
    const root = arg.slice(at + 4).trim();
    if (root && isDirectory(resolveTyped(root)))
      return { query: arg.slice(0, at).trim(), root };
  }
  return { query: arg.trim(), root: undefined };
}

/**
 * `[path] [name…] [#group]`: a leading path is optional (default: current folder).
 * Text starting with `~`, `/` or `.` is always a path, so a mistyped one is reported
 * rather than saved as a name. A path with spaces can be quoted (`"~/My Folder" Work`);
 * unquoted, the longest run of leading words that names a folder is the path.
 */
function parseAddFavorite(arg: string) {
  let text = arg.trim();
  let quoted: string | undefined;
  const quote = /^(["'])(.*?)\1(?:\s+|$)/.exec(text);
  if (quote) {
    quoted = quote[2];
    text = text.slice(quote[0].length);
  }
  const words = text.split(/\s+/).filter(Boolean);
  const groupAt = words.findIndex((w) => w.startsWith("#") && w.length > 1);
  const group = groupAt >= 0 ? words.splice(groupAt, 1)[0].slice(1) : undefined;
  if (quoted !== undefined)
    return { path: quoted, name: words.join(" "), group };
  if (!/^[~/.]/.test(words[0] ?? ""))
    return { path: undefined, name: words.join(" "), group };
  for (let end = words.length; end > 1; end--) {
    const path = words.slice(0, end).join(" ");
    if (isDirectory(resolveTyped(path)))
      return { path, name: words.slice(end).join(" "), group };
  }
  return { path: words[0], name: words.slice(1).join(" "), group };
}

const FEATURES: Feature[] = [
  // Go
  {
    name: "open",
    aliases: ["o"],
    title: "Open Folder or Reveal File",
    args: "[path]  (default: clipboard path)",
    group: "Go",
    icon: Icon.Folder,
    completes: "all",
    run: (arg) => ({
      title: arg ? `Open ${where(arg)}` : "Open Clipboard Path or Activate",
      run: () => openTyped(arg),
    }),
  },
  {
    name: "newtab",
    aliases: ["nt"],
    title: "Open in New Tab",
    args: "[path]",
    group: "Go",
    icon: Icon.Plus,
    completes: "all",
    run: (arg) => ({
      title: arg ? `Open ${where(arg)} in New Tab` : "Open Clipboard Path",
      run: () => openTyped(arg, "tab"),
    }),
  },
  {
    name: "newwin",
    aliases: ["nw"],
    title: "Open in New Window",
    args: "[path]",
    group: "Go",
    icon: Icon.AppWindow,
    completes: "all",
    run: (arg) => ({
      title: arg ? `Open ${where(arg)} in New Window` : "Open Clipboard Path",
      run: () => openTyped(arg, "window"),
    }),
  },
  {
    name: "reveal",
    aliases: ["r"],
    title: "Reveal Path",
    args: "<path>",
    group: "Go",
    icon: Icon.Eye,
    completes: "all",
    run: (arg) =>
      arg
        ? { title: `Reveal ${where(arg)}`, run: () => revealTyped(arg) }
        : undefined,
  },
  {
    name: "tabs",
    aliases: ["tb"],
    title: "Open Tabs",
    args: "[filter]",
    group: "Go",
    icon: Icon.AppWindowGrid2x2,
    list: ({ arg }) => <OpenTabItems filter={arg} />,
  },
  {
    name: "recent",
    aliases: ["rc"],
    title: "Recent Folders",
    args: "[filter]",
    group: "Go",
    icon: Icon.Clock,
    list: ({ arg }) => <RecentItems filter={arg} />,
  },
  {
    name: "fav",
    aliases: ["f"],
    title: "Favorites",
    args: "[name]",
    group: "Go",
    icon: Icon.Star,
    list: ({ arg }) => <FavoriteItems filter={arg} />,
    exact: (arg) => {
      const fav = favorites().find((f) => same(f.name, arg));
      return fav
        ? () => openInFolmatic("favorite", { name: fav.name })
        : undefined;
    },
  },
  {
    name: "set",
    aliases: ["ts"],
    title: "Tab Sets",
    args: "[name]",
    group: "Go",
    icon: Icon.Sidebar,
    detail: true,
    list: ({ arg }) => <TabSetItems filter={arg} />,
    exact: (arg) => {
      const set = tabSets().find((s) => same(s.name, arg));
      return set
        ? () => openInFolmatic("tabset", { name: set.name })
        : undefined;
    },
  },
  {
    name: "dl",
    aliases: ["downloads"],
    title: "Recent Downloads",
    args: "[filter]",
    group: "Go",
    icon: Icon.Download,
    list: ({ arg }) => <DownloadItems filter={arg} />,
  },
  {
    name: "latest",
    aliases: ["ld"],
    title: "Reveal Latest Download",
    args: "",
    group: "Go",
    icon: Icon.Download,
    run: () => ({ title: "Reveal Latest Download", run: revealLatestDownload }),
  },
  {
    name: "front",
    aliases: ["doc"],
    title: "Reveal Frontmost Document",
    args: "",
    group: "Go",
    icon: Icon.Document,
    run: () => ({
      title: "Reveal the Front App's Document",
      run: revealFrontmostDocument,
    }),
  },
  {
    name: "server",
    aliases: ["sv", "srv"],
    title: "Servers",
    args: "[name]",
    group: "Go",
    icon: Icon.Globe,
    list: ({ arg }) => <ServerItems filter={arg} />,
    exact: (arg) => {
      const server = servers().find((s) => same(s.name, arg));
      return server
        ? () => runFolmaticCommand("server.connect", { name: server.name })
        : undefined;
    },
  },
  {
    name: "layout",
    aliases: ["pl", "panes"],
    title: "Pane Layouts",
    args: "[name]",
    group: "Go",
    icon: Icon.AppWindowGrid2x2,
    list: ({ arg }) => <LayoutItems filter={arg} />,
    exact: (arg) => {
      const layout = paneLayouts().find((l) => same(l.name, arg));
      return layout
        ? () => runFolmaticCommand("pane.layout", { layout: layout.name })
        : undefined;
    },
  },

  // Search
  {
    name: "search",
    aliases: ["/"],
    title: "Search Folder & Subfolders",
    args: "<query> [in <folder>]",
    group: "Search",
    icon: Icon.MagnifyingGlass,
    run: (arg) => {
      const { query, root } = parseSearch(arg);
      if (!query) return undefined;
      return {
        title: `Search “${query}” in ${root ? where(root) : here()}`,
        run: () => searchInFolmatic(query, root),
      };
    },
  },
  {
    name: "find",
    aliases: ["adv"],
    title: "Advanced Search",
    args: "[folder]",
    group: "Search",
    icon: Icon.Binoculars,
    completes: "folders",
    run: (arg) => ({
      title: `Advanced Search in ${arg ? where(arg) : here()}`,
      run: () => advancedSearch(arg),
    }),
  },
  {
    name: "saved",
    aliases: ["ss"],
    title: "Saved Searches",
    args: "[name]",
    group: "Search",
    icon: Icon.SaveDocument,
    list: ({ arg }) => <SavedSearchItems filter={arg} />,
    exact: (arg) => {
      const search = savedSearches().find((s) => same(s.name, arg));
      return search
        ? () => openInFolmatic("saved-search", { name: search.name })
        : undefined;
    },
  },
  {
    name: "tag",
    aliases: ["tg"],
    title: "Tags",
    args: "[name]",
    group: "Search",
    icon: Icon.Tag,
    list: ({ arg }) => <TagItems filter={arg} />,
    exact: (arg) => {
      const { sidebar, others } = allTags();
      const tag = [...sidebar, ...others].find((t) => same(t.name, arg));
      return tag
        ? () => runFolmaticCommand("tag.show", tagArgs(tag))
        : undefined;
    },
  },

  // Do
  {
    name: "sel",
    aliases: ["s"],
    title: "Selection",
    args: "[filter]",
    group: "Do",
    icon: Icon.CheckList,
    list: ({ arg }) => <SelectionItems filter={arg} />,
  },
  {
    name: "new",
    aliases: ["nf"],
    title: "New File from Template",
    args: "[template]",
    group: "Do",
    icon: Icon.NewDocument,
    list: ({ arg }) => <TemplateItems filter={arg} />,
    exact: (arg) => {
      const template = newFileTemplates().find((t) => same(t.name, arg));
      return template
        ? () => runFolmaticCommand("file.new", { template: template.name })
        : undefined;
    },
  },
  {
    name: "paste",
    aliases: ["p", "pa"],
    title: "Paste Clipboard",
    args: "",
    group: "Do",
    icon: Icon.Clipboard,
    run: () => ({
      title: `Paste into ${here()}`,
      run: () => runFolmaticCommand("file.paste"),
    }),
  },
  {
    name: "mkdir",
    aliases: ["nd"],
    title: "New Folder",
    args: "",
    group: "Do",
    icon: Icon.NewFolder,
    run: () => ({
      title: `New Folder in ${here()}`,
      run: () => runFolmaticCommand("folder.new"),
    }),
  },
  {
    name: "col",
    aliases: ["collection"],
    title: "Collection",
    args: "[filter]",
    group: "Do",
    icon: Icon.Tray,
    list: ({ arg }) => <CollectionItems filter={arg} />,
  },
  {
    name: "rename",
    aliases: ["rn"],
    title: "Batch Rename Presets",
    args: "[preset]",
    group: "Do",
    icon: Icon.Text,
    list: ({ arg }) => <RenamePresetItems filter={arg} />,
    exact: (arg) => {
      const preset = renamePresets().find((p) => same(p.name, arg));
      return preset
        ? () => runFolmaticCommand("file.renameWith", { preset: preset.name })
        : undefined;
    },
  },
  {
    name: "convert",
    aliases: ["cv"],
    title: "Image Converter Presets",
    args: "[preset]",
    group: "Do",
    icon: Icon.Image,
    list: ({ arg }) => <ConvertPresetItems filter={arg} />,
    exact: (arg) => {
      const preset = convertPresets().find((p) => same(p.name, arg));
      return preset
        ? () => runFolmaticCommand("file.convertWith", { preset: preset.name })
        : undefined;
    },
  },
  {
    name: "rule",
    aliases: ["ru", "auto"],
    title: "Automation Rules",
    args: "[name]",
    group: "Do",
    icon: Icon.Wand,
    list: ({ arg }) => <RuleItems filter={arg} />,
    exact: (arg) => {
      const rule = automation().rules.find((r) => same(r.name, arg));
      return rule
        ? () => runFolmaticCommand("automation.run", { rule: rule.name })
        : undefined;
    },
  },
  {
    name: "term",
    aliases: ["tm"],
    title: "Open in Folmatic's Terminal",
    args: "[folder]",
    group: "Do",
    icon: Icon.Terminal,
    completes: "folders",
    run: (arg) => ({
      title: `Terminal at ${arg ? where(arg) : here()}`,
      run: () => openTerminal(arg),
    }),
  },
  {
    name: "iterm",
    aliases: ["it"],
    title: "Open in iTerm Tab",
    args: "[folder]",
    group: "Do",
    icon: Icon.Terminal,
    completes: "folders",
    run: (arg) => ({
      title: `iTerm Tab at ${arg ? where(arg) : here()}`,
      run: () => openITerm(arg),
    }),
  },
  {
    name: "copy",
    aliases: ["cp"],
    title: "Copy Current Folder Path",
    args: "",
    group: "Do",
    icon: Icon.Clipboard,
    run: () => ({ title: `Copy ${here()}`, run: copyCurrentFolder }),
  },
  {
    name: "addfav",
    aliases: ["af"],
    title: "Add to Favorites",
    args: "[path] [name] [#group]",
    group: "Do",
    icon: Icon.StarCircle,
    run: (arg) => {
      const { path, name, group } = parseAddFavorite(arg);
      const folder = path ? where(path) : here();
      const label = name ? ` as “${name}”` : "";
      return {
        title: `Add ${folder}${label}${group ? ` to ${group}` : ""}`,
        run: () => addFavoriteFolder(path, name, group),
      };
    },
  },
  {
    name: "cmd",
    aliases: ["c", ">"],
    title: "Run Any Command",
    args: "[filter | id key=value]",
    group: "Do",
    icon: Icon.Bolt,
    list: ({ arg }) => <CommandItems text={arg} />,
    exact: (arg) => {
      const typed = parseTyped(arg);
      if (!looksLikeCommandId(typed.id)) return undefined;
      const entry = CATALOG.find((e) => e.id === typed.id && !e.args);
      return () =>
        runFolmaticCommand(typed.id, { ...entry?.args, ...typed.args });
    },
  },

  // App
  {
    name: "settings",
    aliases: ["pref"],
    title: "Settings",
    args: "[section | search text]",
    group: "App",
    icon: Icon.Gear,
    list: ({ arg }) => <SettingsItems query={arg.trim()} />,
    exact: (arg) => {
      const section = SETTINGS_SECTIONS.find(
        (s) => same(s.title, arg) || same(s.tab, arg),
      );
      return section
        ? () => runFolmaticCommand("app.settings", { tab: section.tab })
        : undefined;
    },
  },
  {
    name: "config",
    aliases: ["cfg"],
    title: "Config Files",
    args: "[filter]",
    group: "App",
    icon: Icon.Document,
    list: ({ arg }) => <ConfigFileItems filter={arg} />,
  },
];

const OPEN = FEATURES[0];
const GROUPS = ["Go", "Search", "Do", "App"] as const;

function lookup(token: string): Feature | undefined {
  const t = token.toLowerCase();
  return FEATURES.find((f) => f.name === t || f.aliases.includes(t));
}

interface Parsed {
  feature?: Feature;
  arg: string;
  /** Text before the argument, e.g. "fav " (empty for a bare path). */
  prefix: string;
  /** First word while no feature is chosen yet. */
  token: string;
}

/**
 * A feature is chosen by its name, or by an alias followed by a space (so
 * typing "f" doesn't jump into favorites before "fav" is finished). Text that
 * starts like a path (`/`, `~`, `.`) means "open".
 */
function parse(text: string): Parsed {
  const input = text.replace(/^\s+/, "");
  if (/^[~/.]/.test(input) && !input.startsWith("/ "))
    return { feature: OPEN, arg: input.trim(), prefix: "", token: "" };
  const match = input.match(/^(\S+)(\s+)?([\s\S]*)$/);
  if (!match) return { arg: "", prefix: "", token: "" };
  const [, token, space, rest] = match;
  const feature = lookup(token);
  if (feature && (space || feature.name === token.toLowerCase()))
    return { feature, arg: rest.trim(), prefix: `${token} `, token };
  return { arg: rest.trim(), prefix: "", token };
}

const typedPathExists = (arg: string) => existsSync(resolveTyped(arg));

interface Completion {
  path: string;
  isDirectory: boolean;
}

/** Children of the typed path's folder whose names start with its last part. */
function completions(arg: string, foldersOnly: boolean): Completion[] {
  if (!arg) return [];
  const absolute = resolveTyped(arg);
  const typedFolder = arg.endsWith("/") || arg === "~";
  const folder = typedFolder ? absolute : dirname(absolute);
  const start = typedFolder ? "" : basename(absolute).toLowerCase();
  try {
    return readdirSync(folder)
      .filter(
        (name) =>
          name.toLowerCase().startsWith(start) &&
          (start.startsWith(".") || !name.startsWith(".")),
      )
      .map((name) => {
        const path = join(folder, name);
        return { path, isDirectory: isDirectory(path) };
      })
      .filter((entry) => !foldersOnly || entry.isDirectory)
      .sort(
        (a, b) =>
          Number(b.isDirectory) - Number(a.isDirectory) ||
          a.path.localeCompare(b.path),
      )
      .slice(0, 50);
  } catch {
    return [];
  }
}

function FeatureMenu({
  token,
  setText,
}: {
  token: string;
  setText: (text: string) => void;
}) {
  const t = token.toLowerCase();
  const shown = FEATURES.filter(
    (f) =>
      !t ||
      f.name.startsWith(t) ||
      f.aliases.some((a) => a.startsWith(t)) ||
      f.title.toLowerCase().includes(t),
  );
  return (
    <>
      {GROUPS.map((group) => (
        <List.Section key={group} title={group}>
          {shown
            .filter((f) => f.group === group)
            .map((f) => (
              <List.Item
                key={f.name}
                title={f.name}
                subtitle={`${f.title}${f.args ? ` — ${f.name} ${f.args}` : ""}`}
                icon={f.icon}
                accessories={f.aliases.map((alias) => ({ tag: alias }))}
                actions={
                  <ActionPanel>
                    <Action
                      title={`Use ${f.title}`}
                      icon={Icon.ArrowRight}
                      onAction={() => setText(`${f.name} `)}
                    />
                    {f.run?.("") && (
                      <Action
                        title="Run Now"
                        icon={Icon.Play}
                        onAction={() => f.run?.("")?.run()}
                      />
                    )}
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
    </>
  );
}

/** Fallbacks for text that isn't a feature: search for it, or run it as a command id. */
function FallbackItems({ text }: { text: string }) {
  const typed = parseTyped(text);
  return (
    <List.Section title="Run">
      {looksLikeCommandId(typed.id) && (
        <List.Item
          title={`Run Command ${text.trim()}`}
          icon={Icon.Bolt}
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
      )}
      <List.Item
        title={`Search “${text.trim()}” in ${here()}`}
        icon={Icon.MagnifyingGlass}
        actions={
          <ActionPanel>
            <Action
              title="Search in Folmatic"
              icon={Icon.MagnifyingGlass}
              onAction={() => searchInFolmatic(text.trim())}
            />
          </ActionPanel>
        }
      />
    </List.Section>
  );
}

function ActionFeatureItems({
  feature,
  parsed,
  setText,
}: {
  feature: Feature;
  parsed: Parsed;
  setText: (text: string) => void;
}) {
  const action = feature.run?.(parsed.arg);
  // A partial path only offers completions until it names something real.
  const ready =
    !feature.completes || !parsed.arg || typedPathExists(parsed.arg);
  const options = feature.completes
    ? completions(parsed.arg, feature.completes === "folders")
    : [];

  return (
    <>
      <List.EmptyView
        icon={feature.icon}
        title={feature.title}
        description={`${feature.name} ${feature.args}`}
      />
      {action && ready && (
        <List.Item
          title={action.title}
          subtitle={feature.title}
          icon={feature.icon}
          actions={
            <ActionPanel>
              <Action
                title={action.title}
                icon={Icon.Play}
                onAction={action.run}
              />
            </ActionPanel>
          }
        />
      )}
      {options.length > 0 && (
        <List.Section title="Completions" subtitle="⌘→ completes">
          {options.map((option) => {
            const completed = `${parsed.prefix}${tildify(option.path)}${option.isDirectory ? "/" : ""}`;
            const run = feature.run?.(option.path);
            return (
              <List.Item
                key={option.path}
                title={basename(option.path)}
                subtitle={tildify(dirname(option.path))}
                icon={{ fileIcon: option.path }}
                actions={
                  <ActionPanel>
                    {run && (
                      <Action
                        title={run.title}
                        icon={feature.icon}
                        onAction={run.run}
                      />
                    )}
                    {option.isDirectory ? (
                      <Action
                        title="Open in New Tab"
                        icon={Icon.Plus}
                        onAction={() => showInFolmatic(option.path, "tab")}
                      />
                    ) : (
                      <Action
                        title="Reveal in Folmatic"
                        icon={Icon.Eye}
                        onAction={() => revealTyped(option.path)}
                      />
                    )}
                    <Action
                      title="Complete Path"
                      icon={Icon.ArrowRight}
                      shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
                      onAction={() => setText(completed)}
                    />
                    <Action.CopyToClipboard
                      title="Copy Path"
                      content={option.path}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </>
  );
}

/** Shown instead of the features while Folmatic isn't installed. */
function FolmaticMissing() {
  return (
    <List>
      <List.EmptyView
        icon="folmatic.png"
        title="Folmatic isn't installed"
        description="Folmatic is a fast, native file manager for Mac that you drive from the keyboard. Download it and try every feature free for 14 days."
        actions={
          <ActionPanel>
            <Action.OpenInBrowser
              title="Download Folmatic"
              icon={Icon.Download}
              url={DOWNLOAD_URL}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}

/** What to run immediately when launched with arguments, if anything. */
function immediateRun(parsed: Parsed): Run | undefined {
  const { feature, arg } = parsed;
  if (!feature) return undefined;
  if (feature.list) return arg ? feature.exact?.(arg) : undefined;
  if (feature.completes && arg && !typedPathExists(arg)) return undefined;
  return feature.run?.(arg)?.run;
}

export default function Command(
  props: LaunchProps<{ arguments: Arguments.FolmaticHub }>,
) {
  const typed = (props.arguments.input ?? props.fallbackText ?? "").trim();
  // Launch text is complete, so a bare alias ("cp", "tb") already picks its feature.
  const initial =
    typed && !parse(typed).feature && parse(`${typed} `).feature
      ? `${typed} `
      : typed;
  const [text, setText] = useState(initial);
  const [running, setRunning] = useState(() =>
    initial ? Boolean(immediateRun(parse(initial))) : false,
  );
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !running) return;
    started.current = true;
    const run = immediateRun(parse(initial));
    run?.().finally(() => setRunning(false));
  }, []);

  const { data: installed, isLoading: checking } =
    usePromise(isFolmaticInstalled);

  if (running) return <List isLoading searchBarPlaceholder="Running…" />;
  if (installed === false) return <FolmaticMissing />;

  const parsed = parse(text);
  const { feature } = parsed;
  const FeatureList = feature?.list;

  return (
    <List
      searchText={text}
      onSearchTextChange={setText}
      filtering={false}
      isLoading={checking}
      isShowingDetail={Boolean(feature?.detail)}
      searchBarPlaceholder={
        feature
          ? `${feature.name} ${feature.args}`
          : "Feature and arguments — e.g. fav dow, open ~/Code, search readme"
      }
    >
      {/* Nothing until the install check is done, so the features don't flash up
          before the "isn't installed" view. */}
      {!checking && !feature && (
        <>
          <FeatureMenu token={parsed.token} setText={setText} />
          {text.trim() && <FallbackItems text={text} />}
        </>
      )}
      {!checking && FeatureList && <FeatureList arg={parsed.arg} />}
      {!checking && feature && !feature.list && (
        <ActionFeatureItems
          feature={feature}
          parsed={parsed}
          setText={setText}
        />
      )}
    </List>
  );
}
