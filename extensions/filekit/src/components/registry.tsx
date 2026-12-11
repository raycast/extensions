/**
 * The action registry: every action FileKit can run on a selection, from every provider.
 * File Actions, FileKit Home and Select Files all read from here, so an action is defined once.
 */
import { Action, Icon, type Image } from "@raycast/api";
import { lstat } from "node:fs/promises";
import { DestinationPicker } from "./DestinationPicker";
import { RenameForm } from "./RenameForm";
import { extraFileActions } from "./extra-actions";
import { pdfFileActions } from "./pdf/pdf-actions";
import { mediaFileActions } from "./media/media-actions";
import { searchFileActions } from "./search/search-actions";
import { securityFileActions } from "./security/security-actions";
import { syncFileActions } from "./sync/sync-actions";
import { intelligenceFileActions } from "./intelligence/intelligence-actions";
import { advancedDevActions } from "./dev/advanced-actions";
import type { FileAction, SelectionInfo } from "./file-action-types";
import {
  copyContents,
  copyPaths,
  cutItems,
  duplicateItems,
  openInEditor,
  openInGitClient,
  openInImageEditor,
  openInTerminal,
  transferItems,
} from "../lib/actions/flows";
import { IMAGE_EXTENSIONS } from "../lib/apps/catalog";
import { extensionOf } from "../lib/filesystem/names";
import { showFailure } from "../lib/feedback";

const onlyFiles = (i: SelectionInfo) => i.folders === 0;
const single = (i: SelectionInfo) => i.paths.length === 1;

export const BASE_ACTIONS: FileAction[] = [
  { id: "copy-path", section: "Clipboard", title: "Copy Path", icon: Icon.Clipboard, run: (p) => copyPaths(p, "path") },
  {
    id: "copy-quoted",
    section: "Clipboard",
    title: "Copy Path for Shell",
    icon: Icon.Terminal,
    keywords: ["quoted", "escape"],
    run: (p) => copyPaths(p, "quoted"),
  },
  {
    id: "copy-relative",
    section: "Clipboard",
    title: "Copy Relative Path",
    icon: Icon.Clipboard,
    keywords: ["git", "project"],
    run: (p) => copyPaths(p, "relative"),
  },
  {
    id: "copy-tilde",
    section: "Clipboard",
    title: "Copy Path with ~",
    icon: Icon.House,
    run: (p) => copyPaths(p, "tilde"),
  },
  { id: "copy-name", section: "Clipboard", title: "Copy Filename", icon: Icon.Text, run: (p) => copyPaths(p, "name") },
  {
    id: "copy-stem",
    section: "Clipboard",
    title: "Copy Filename without Extension",
    icon: Icon.Text,
    run: (p) => copyPaths(p, "stem"),
  },
  {
    id: "copy-parent",
    section: "Clipboard",
    title: "Copy Parent Folder Path",
    icon: Icon.Folder,
    run: (p) => copyPaths(p, "parent"),
  },
  {
    id: "copy-contents",
    section: "Clipboard",
    title: "Copy File Contents",
    icon: Icon.CopyClipboard,
    applies: onlyFiles,
    run: (p) => copyContents(p),
  },
  {
    id: "cut",
    section: "Clipboard",
    title: "Cut",
    icon: Icon.ArrowRightCircle,
    keywords: ["move later"],
    run: (p) => cutItems(p),
  },

  {
    id: "rename",
    section: "File Management",
    title: "Rename…",
    icon: Icon.Pencil,
    applies: single,
    view: (p, prefs) => <RenameForm path={p[0]} prefs={prefs} />,
  },
  {
    id: "duplicate",
    section: "File Management",
    title: "Duplicate",
    icon: Icon.Duplicate,
    run: (p, prefs) => duplicateItems(p, prefs),
  },
  {
    id: "copy-to",
    section: "File Management",
    title: "Copy To…",
    icon: Icon.CopyClipboard,
    view: (p, prefs) => (
      <DestinationPicker
        verb="Copy"
        sources={p}
        onPick={(dir) => transferItems(p, dir, "copy", prefs).catch(showFailure)}
      />
    ),
  },
  {
    id: "move-to",
    section: "File Management",
    title: "Move To…",
    icon: Icon.ArrowRight,
    view: (p, prefs) => (
      <DestinationPicker
        verb="Move"
        sources={p}
        onPick={(dir) => transferItems(p, dir, "move", prefs).catch(showFailure)}
      />
    ),
  },

  {
    id: "terminal",
    section: "Developer Tools",
    title: "Open in Terminal",
    icon: Icon.Terminal,
    run: (p, prefs) => openInTerminal(p, prefs),
  },
  {
    id: "editor",
    section: "Developer Tools",
    title: "Open in Editor",
    icon: Icon.Code,
    run: (p, prefs) => openInEditor(p, prefs),
  },
  {
    id: "image-editor",
    section: "Developer Tools",
    title: "Open in Image Editor",
    icon: Icon.Image,
    applies: (i) => i.folders === 0 && i.paths.every((p) => IMAGE_EXTENSIONS.has(extensionOf(p))),
    run: (p, prefs) => openInImageEditor(p, prefs),
  },
  {
    id: "git-client",
    section: "Developer Tools",
    title: "Open in Git Client",
    icon: Icon.Tree,
    keywords: ["tower", "fork", "repository"],
    run: (p, prefs) => openInGitClient(p, prefs),
  },
  {
    id: "open-with",
    section: "Developer Tools",
    title: "Open With…",
    icon: Icon.AppWindowGrid3x3,
    applies: single,
    element: (p) => <Action.OpenWith path={p[0]} />,
  },
];

/** File Actions reuse the command icons, so the same action looks the same everywhere. */
export const ASSET_ICON: Record<string, string> = {
  "copy-path": "copy-path.png",
  "copy-quoted": "copy-path.png",
  "copy-relative": "copy-relative-path.png",
  "copy-tilde": "copy-relative-path.png",
  "copy-name": "copy-filename.png",
  "copy-stem": "copy-filename.png",
  "copy-parent": "copy-path.png",
  "copy-contents": "copy-file-contents.png",
  cut: "cut-files.png",
  rename: "batch-rename.png",
  "batch-rename": "batch-rename.png",
  duplicate: "duplicate-files.png",
  "copy-to": "copy-to.png",
  "move-to": "move-to.png",
  compress: "compress-files.png",
  extract: "extract-archive.png",
  convert: "convert-files.png",
  "strip-metadata": "remove-image-metadata.png",
  optimize: "optimize-images.png",
  terminal: "open-in-terminal.png",
  editor: "open-in-editor.png",
  "image-editor": "resize-images.png",
  "git-client": "open-in-git-client.png",
  info: "file-info.png",
  checksum: "checksum.png",
  "save-template": "manage-templates.png",
  "save-scaffold": "create-project.png",
  "smart-organize": "smart-organize.png",
  "analyze-folder": "analyze-folder.png",
  "find-duplicates": "find-duplicates.png",
  "clean-up": "clean-up-storage.png",
  review: "clean-up-storage.png",
  "format-data": "format-data.png",
  compare: "compare-files.png",
  "search-in-files": "search-in-files.png",
  "transform-text": "transform-text.png",
  "directory-tree": "directory-tree.png",
  "project-inspector": "project-inspector.png",
  "checksum-manifest": "checksum-manifest.png",
  "quick-look": "quick-look.png",
  tags: "manage-tags.png",
  dates: "change-dates.png",
  "pdf-toolkit": "pdf-toolkit.png",
  "merge-pdfs": "pdf-toolkit.png",
  "images-to-pdf": "pdf-toolkit.png",
  "document-to-pdf": "pdf-toolkit.png",
  "recognize-text": "recognize-text.png",
  "media-toolkit": "media-toolkit.png",
  "media-info": "media-toolkit.png",
  "search-here": "search-files.png",
  "find-similar": "find-duplicates.png",
  "security-toolkit": "security-privacy.png",
  "secure-share": "security-privacy.png",
  encrypt: "security-privacy.png",
  "scan-secrets": "security-privacy.png",
  "compare-folders": "compare-sync.png",
  "sync-folder": "compare-sync.png",
  "smart-rename": "ask-filekit.png",
  "suggest-folders": "ask-filekit.png",
  summarize: "ask-filekit.png",
  "export-context": "export-project-context.png",
  "replace-in-files": "transform-text.png",
  "project-insights": "project-inspector.png",
};

/** A source of actions. Providers are how new groups of actions plug in without touching the views. */
export interface ActionProvider {
  id: string;
  actions: () => FileAction[];
}

export const ACTION_PROVIDERS: ActionProvider[] = [
  { id: "core", actions: () => BASE_ACTIONS },
  { id: "extended", actions: extraFileActions },
  { id: "documents", actions: pdfFileActions },
  { id: "media", actions: mediaFileActions },
  { id: "search", actions: searchFileActions },
  { id: "security", actions: securityFileActions },
  { id: "sync", actions: syncFileActions },
  { id: "intelligence", actions: intelligenceFileActions },
  { id: "developer", actions: advancedDevActions },
];

export function allFileActions(): FileAction[] {
  return ACTION_PROVIDERS.flatMap((p) => p.actions());
}

export function actionIcon(a: FileAction): Image.ImageLike {
  return ASSET_ICON[a.id] ?? a.icon;
}

export async function inspectSelection(paths: string[]): Promise<SelectionInfo> {
  let folders = 0;
  for (const path of paths) {
    if ((await lstat(path).catch(() => undefined))?.isDirectory()) {
      folders += 1;
    }
  }
  return { paths, files: paths.length - folders, folders };
}
