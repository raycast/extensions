import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  LaunchType,
  LocalStorage,
  Widget,
  getPreferenceValues,
  launchCommand,
  showHUD,
} from "@raycast/api";
import { useEffect, useState, type ReactElement } from "react";
import { loadBookmarkFolders } from "../lib/bookmarks";
import {
  COLOR_KEY,
  DEFAULT_FOLDER,
  PNG_EXPORT_SUPPORTED,
  QUICK_ACTION_KEY,
  getFolderColor,
  getFolderIcon,
  isQuickActionPreferenceValue,
} from "../lib/constants";
import { copyPng, downloadSvg } from "../lib/icon-export";
import { colorSvg, svgToDataUri, svgToJsx, svgToSvelte, svgToVue } from "../lib/icon-utils";
import type { BookmarkFolder, BrowseLaunchContext, HugeIcon, QuickActionPreference } from "../lib/types";

type WidgetPreferences = Preferences.Widgets.BookmarkedIcons;
type ActionKey = "copy-svg" | "copy-jsx" | "copy-png" | "download-svg" | "view-styles";

/** Raycast shows at most twelve items on a card. */
const MAX_ITEMS = 12;

interface ShelfIcon extends HugeIcon {
  folder: BookmarkFolder;
}

interface Shelf {
  icons: ShelfIcon[];
  /** What the card is showing, for its empty state. */
  label: string;
  /** False when the configured folder doesn't exist. */
  found: boolean;
  /** Show each icon's folder, for cards that mix folders. */
  showFolders: boolean;
  color: string;
  clickAction: ActionKey;
}

function newestFirst(folder: BookmarkFolder): ShelfIcon[] {
  // Bookmarks are appended as they're saved, so the newest come last.
  return [...folder.icons].reverse().map((icon) => ({ ...icon, folder }));
}

function interleave(lists: ShelfIcon[][]): ShelfIcon[] {
  // Take the newest icon of each folder in turn, so one large folder can't fill the whole card.
  const result: ShelfIcon[] = [];
  const seen = new Set<string>();
  const longest = Math.max(0, ...lists.map((list) => list.length));

  for (let index = 0; index < longest; index++) {
    for (const list of lists) {
      const icon = list[index];

      if (icon && !seen.has(icon.name)) {
        seen.add(icon.name);
        result.push(icon);
      }
    }
  }

  return result;
}

function resolveClickAction(
  clickAction: string,
  storedQuickAction: string | undefined,
  quickAction: string,
): ActionKey {
  if (clickAction !== "browse-default") {
    return clickAction as ActionKey;
  }

  // "Same as Browse Hugeicons" follows the setting saved in Configure Settings, then the extension preference.
  if (isQuickActionPreferenceValue(storedQuickAction)) {
    return storedQuickAction;
  }

  return isQuickActionPreferenceValue(quickAction) ? (quickAction as QuickActionPreference) : "view-styles";
}

async function loadShelf(preferences: WidgetPreferences): Promise<Shelf> {
  const [folders, storedColor, storedQuickAction] = await Promise.all([
    loadBookmarkFolders(),
    LocalStorage.getItem<string>(COLOR_KEY),
    LocalStorage.getItem<string>(QUICK_ACTION_KEY),
  ]);
  const color = storedColor || preferences.defaultColor || "auto";
  const clickAction = resolveClickAction(preferences.clickAction, storedQuickAction, preferences.quickAction);
  const base = { color, clickAction };

  if (preferences.source === "all") {
    return {
      ...base,
      icons: interleave(folders.map(newestFirst)).slice(0, MAX_ITEMS),
      label: "Your bookmarks",
      found: true,
      showFolders: true,
    };
  }

  const folderName = preferences.source === "folder" ? preferences.folder?.trim() : "";
  // In folder mode an empty name matches nothing, so the card says no folder is chosen instead of showing Favorites.
  const folder =
    preferences.source === "folder"
      ? folderName
        ? folders.find((candidate) => candidate.name.trim().toLowerCase() === folderName.toLowerCase())
        : undefined
      : folders.find((candidate) => candidate.id === DEFAULT_FOLDER.id);

  return {
    ...base,
    icons: folder ? newestFirst(folder).slice(0, MAX_ITEMS) : [],
    label: folder?.name ?? folderName ?? DEFAULT_FOLDER.name,
    found: Boolean(folder),
    showFolders: false,
  };
}

async function copyTextWithHUD(content: string, message: string): Promise<void> {
  await Clipboard.copy(content);
  await showHUD(message);
}

async function openStyles(iconName: string): Promise<void> {
  const context: BrowseLaunchContext = { iconName };
  await launchCommand({ name: "browse-hugeicons", type: LaunchType.UserInitiated, context });
}

async function openCommand(name: "browse-hugeicons" | "bookmarks" | "create-folder"): Promise<void> {
  await launchCommand({ name, type: LaunchType.UserInitiated });
}

function getIconImage(icon: HugeIcon, color: string) {
  // "auto" is drawn by tinting, so the icon follows the theme even if the card was saved in the other one.
  if (color === "auto") {
    return { source: svgToDataUri(icon.svg, "#000000"), tintColor: Color.PrimaryText };
  }

  return { source: svgToDataUri(icon.svg, color) };
}

function IconActions({ icon, shelf }: { icon: ShelfIcon; shelf: Shelf }) {
  // Exports resolve "auto" when the action runs, like the commands do.
  const { color } = shelf;
  const svg = () => colorSvg(icon.svg, color);
  const actions: Record<ActionKey, ReactElement | null> = {
    "copy-svg": (
      <Action
        key="copy-svg"
        title="Copy SVG"
        icon={Icon.Clipboard}
        onAction={() => copyTextWithHUD(svg(), `Copied ${icon.name} as SVG`)}
      />
    ),
    "copy-jsx": (
      <Action
        key="copy-jsx"
        title="Copy React (Jsx)"
        icon={Icon.Code}
        onAction={() => copyTextWithHUD(svgToJsx(icon.svg, icon.name, color), `Copied ${icon.name} as React JSX`)}
      />
    ),
    "copy-png": PNG_EXPORT_SUPPORTED ? (
      <Action key="copy-png" title="Copy Png" icon={Icon.Image} onAction={() => copyPng(svg())} />
    ) : null,
    "download-svg": (
      <Action
        key="download-svg"
        title="Download SVG"
        icon={Icon.Download}
        onAction={() => downloadSvg(svg(), icon.name)}
      />
    ),
    "view-styles": (
      <Action key="view-styles" title="View All Styles" icon={Icon.Eye} onAction={() => openStyles(icon.name)} />
    ),
  };
  const rest = (["copy-svg", "copy-jsx", "copy-png", "download-svg", "view-styles"] as const).filter(
    (key) => key !== shelf.clickAction,
  );

  return (
    <ActionPanel title={icon.name}>
      {actions[shelf.clickAction] ?? actions["copy-svg"]}
      {rest.map((key) => actions[key])}
      <ActionPanel.Submenu title="Copy as Component" icon={Icon.CodeBlock}>
        <Action
          title="Vue (Sfc)"
          icon={Icon.Code}
          onAction={() => copyTextWithHUD(svgToVue(icon.svg, icon.name, color), `Copied ${icon.name} as Vue SFC`)}
        />
        <Action
          title="Svelte"
          icon={Icon.Code}
          onAction={() => copyTextWithHUD(svgToSvelte(icon.svg, icon.name, color), `Copied ${icon.name} as Svelte`)}
        />
      </ActionPanel.Submenu>
      <Action
        title="Copy Icon Name"
        icon={Icon.Text}
        onAction={() => copyTextWithHUD(icon.name, `Copied ${icon.name}`)}
      />
    </ActionPanel>
  );
}

export default function BookmarkedIconsWidget() {
  const preferences = getPreferenceValues<WidgetPreferences>();
  const [shelf, setShelf] = useState<Shelf>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    loadShelf(preferences)
      .then(setShelf)
      .catch((loadError: unknown) => {
        setError(loadError instanceof Error ? loadError.message : "Could not read bookmarks");
      });
  }, []);

  let emptyTitle = "No bookmarks yet";
  let emptySubtitle = "Star icons in Browse Hugeicons and they'll appear here.";

  if (error) {
    emptyTitle = "Couldn't load bookmarks";
    emptySubtitle = error;
  } else if (shelf && !shelf.found) {
    emptyTitle = shelf.label ? `No folder named "${shelf.label}"` : "No folder chosen";
    emptySubtitle = "Set the folder name in Configure Widget.";
  } else if (shelf && !shelf.showFolders) {
    emptyTitle = `${shelf.label} is empty`;
  }

  return (
    <Widget.List
      isLoading={!shelf && !error}
      layout={preferences.layout === "rows" ? Widget.List.Layout.Rows : Widget.List.Layout.Tiles}
      actions={
        <ActionPanel>
          <Action
            title="Browse Hugeicons"
            icon={Icon.MagnifyingGlass}
            onAction={() => openCommand("browse-hugeicons")}
          />
          <Action title="View Bookmarks" icon={Icon.Star} onAction={() => openCommand("bookmarks")} />
          <Action title="Create Bookmark Folder" icon={Icon.NewFolder} onAction={() => openCommand("create-folder")} />
        </ActionPanel>
      }
    >
      {shelf?.icons.map((icon) => (
        <Widget.List.Item
          key={icon.name}
          id={icon.name}
          title={icon.name}
          icon={{ value: getIconImage(icon, shelf.color), tooltip: `${icon.name} · ${icon.folder.name}` }}
          accessories={
            shelf.showFolders
              ? [
                  {
                    icon: { source: getFolderIcon(icon.folder.icon), tintColor: getFolderColor(icon.folder.color) },
                    tooltip: icon.folder.name,
                  },
                ]
              : undefined
          }
          actions={<IconActions icon={icon} shelf={shelf} />}
        />
      ))}
      <Widget.EmptyState title={emptyTitle} subtitle={emptySubtitle} />
    </Widget.List>
  );
}
