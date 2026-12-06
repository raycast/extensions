import { Icon } from "@raycast/api";
import { compressSelection, extractSelection, isArchive } from "../lib/actions/archive-flows";
import { runImageTool } from "../lib/actions/convert-flows";
import { ConvertList } from "./ConvertList";
import { BatchRenameForm } from "./BatchRenameForm";
import { ChecksumList } from "./ChecksumList";
import type { FileAction } from "./file-action-types";
import { FileInfoList } from "./FileInfoList";
import { SaveScaffoldForm } from "./ProjectForms";
import { TemplateFromFile } from "./TemplateFromFile";
import { AnalyzeView } from "./AnalyzeView";
import { CleanupView } from "./CleanupView";
import { DuplicatesView } from "./DuplicatesView";
import { OrganizeView } from "./OrganizeView";
import { removeItems } from "../lib/actions/organize-flows";
import { dataFormatOf } from "../lib/dev/structured";
import { extensionOf } from "../lib/filesystem/names";
import { CompareView } from "./dev/CompareView";
import { EnvView } from "./dev/EnvView";
import { FormatDataView } from "./dev/FormatDataView";
import { ManifestView } from "./dev/ManifestView";
import { ProjectView } from "./dev/ProjectView";
import { SearchView } from "./dev/SearchView";
import { TransformView } from "./dev/TransformView";
import { TreeView } from "./dev/TreeView";
import { CommentGate, DatesForm } from "./macos/DatesForm";
import { TagsView } from "./macos/TagsView";
import { createLinks } from "../lib/actions/metadata-flows";
import { revealForAirDrop } from "../lib/macos/metadata";
import { QuickLookView } from "./macos/QuickLookView";

/** Actions from later versions (archives, bulk rename, info). Kept separate so File Actions stays small. */
export function extraFileActions(): FileAction[] {
  return [
    {
      id: "batch-rename",
      section: "File Management",
      title: "Batch Rename…",
      icon: Icon.Pencil,
      keywords: ["rename", "number", "replace", "regex"],
      view: (p, prefs) => <BatchRenameForm paths={p} prefs={prefs} />,
    },
    {
      id: "compress",
      section: "Convert & Compress",
      title: "Compress to Zip",
      icon: Icon.Box,
      keywords: ["zip", "archive"],
      run: (p, prefs) => compressSelection(p, prefs),
    },
    {
      id: "extract",
      section: "Convert & Compress",
      title: "Extract Archive",
      icon: Icon.Box,
      keywords: ["unzip", "untar", "decompress"],
      applies: (i) => i.paths.some(isArchive),
      run: (p, prefs) => extractSelection(p, prefs),
    },
    {
      id: "convert",
      section: "Convert & Compress",
      title: "Convert…",
      icon: Icon.Switch,
      keywords: ["format", "png", "jpg", "pdf", "docx", "markdown", "yaml", "csv", "mp4", "mp3", "resize"],
      applies: (i) => i.folders === 0,
      view: (p, prefs) => <ConvertList paths={p} prefs={prefs} />,
    },
    {
      id: "strip-metadata",
      section: "Convert & Compress",
      title: "Remove Image Metadata",
      icon: Icon.EyeDisabled,
      keywords: ["exif", "gps", "privacy"],
      applies: (i) => i.folders === 0,
      run: (p, prefs) => runImageTool(p, prefs, "image:strip-metadata"),
    },
    {
      id: "optimize",
      section: "Convert & Compress",
      title: "Optimize Images",
      icon: Icon.Gauge,
      keywords: ["compress", "smaller", "jpeg"],
      applies: (i) => i.folders === 0,
      run: (p, prefs) => runImageTool(p, prefs, "image:optimize"),
    },
    {
      id: "info",
      section: "Developer Tools",
      title: "File Info",
      icon: Icon.Info,
      keywords: ["size", "details", "metadata"],
      view: (p) => <FileInfoList paths={p} />,
    },
    {
      id: "checksum",
      section: "Developer Tools",
      title: "Calculate Checksum",
      icon: Icon.Fingerprint,
      keywords: ["hash", "sha256", "md5", "verify"],
      applies: (i) => i.folders === 0,
      view: (p) => <ChecksumList paths={p} />,
    },
    {
      id: "save-template",
      section: "Developer Tools",
      title: "Save as File Template…",
      icon: Icon.SaveDocument,
      keywords: ["template", "new file"],
      applies: (i) => i.paths.length === 1 && i.folders === 0,
      view: (p) => <TemplateFromFile path={p[0]} />,
    },
    {
      id: "save-scaffold",
      section: "Developer Tools",
      title: "Save as Project Template…",
      icon: Icon.Hammer,
      keywords: ["scaffold", "boilerplate", "project"],
      applies: (i) => i.paths.length === 1 && i.folders === 1,
      view: (p) => <SaveScaffoldForm dir={p[0]} />,
    },
    {
      id: "smart-organize",
      section: "File Management",
      title: "Smart Organize…",
      icon: Icon.Folder,
      keywords: ["sort", "tidy", "clean"],
      applies: (i) => i.paths.length === 1 && i.folders === 1,
      view: (p, prefs) => <OrganizeView root={p[0]} prefs={prefs} />,
    },
    {
      id: "analyze-folder",
      section: "File Management",
      title: "Analyze Folder",
      icon: Icon.PieChart,
      keywords: ["size", "space", "storage"],
      applies: (i) => i.paths.length === 1 && i.folders === 1,
      view: (p, prefs) => <AnalyzeView root={p[0]} prefs={prefs} />,
    },
    {
      id: "find-duplicates",
      section: "File Management",
      title: "Find Duplicates",
      icon: Icon.CopyClipboard,
      keywords: ["duplicate", "same", "copies"],
      applies: (i) => i.paths.length === 1 && i.folders === 1,
      view: (p, prefs) => <DuplicatesView root={p[0]} prefs={prefs} />,
    },
    {
      id: "clean-up",
      section: "File Management",
      title: "Clean Up Storage",
      icon: Icon.Trash,
      keywords: ["large", "old", "empty"],
      applies: (i) => i.paths.length === 1 && i.folders === 1,
      view: (p, prefs) => <CleanupView root={p[0]} prefs={prefs} />,
    },
    {
      id: "review",
      section: "File Management",
      title: "Move to Review Folder",
      icon: Icon.Tray,
      keywords: ["later", "trash", "remove", "declutter"],
      run: (p, prefs) => removeItems(p, "review", prefs).then(() => undefined),
    },
    {
      id: "format-data",
      section: "Developer Tools",
      title: "Format & Validate…",
      icon: Icon.CodeBlock,
      keywords: ["json", "yaml", "xml", "pretty", "minify", "lint"],
      applies: (i) => i.paths.length === 1 && i.folders === 0 && dataFormatOf(extensionOf(i.paths[0])) !== undefined,
      view: (p, prefs) => <FormatDataView path={p[0]} prefs={prefs} />,
    },
    {
      id: "compare",
      section: "Developer Tools",
      title: "Compare Files",
      icon: Icon.Switch,
      keywords: ["diff"],
      applies: (i) => i.folders === 0 && (i.paths.length === 2 || i.paths.length === 1),
      view: (p, prefs) => <CompareView paths={p.slice(0, 2)} prefs={prefs} />,
    },
    {
      id: "search-in-files",
      section: "Developer Tools",
      title: "Search in Files…",
      icon: Icon.MagnifyingGlass,
      keywords: ["grep", "find", "text"],
      view: (p, prefs) => <SearchView paths={p} prefs={prefs} />,
    },
    {
      id: "transform-text",
      section: "Developer Tools",
      title: "Transform Text…",
      icon: Icon.Text,
      keywords: ["line endings", "crlf", "bom", "base64", "encoding", "count", "split", "merge"],
      applies: (i) => i.folders === 0,
      view: (p, prefs) => <TransformView paths={p} prefs={prefs} />,
    },
    {
      id: "env",
      section: "Developer Tools",
      title: "Inspect .env",
      icon: Icon.Lock,
      keywords: ["environment", "secrets"],
      applies: (i) => i.paths.length === 1 && i.folders === 0 && /(^|\/)\.env[^/]*$/.test(i.paths[0]),
      view: (p, prefs) => <EnvView path={p[0]} prefs={prefs} />,
    },
    {
      id: "directory-tree",
      section: "Developer Tools",
      title: "Directory Tree",
      icon: Icon.List,
      applies: (i) => i.paths.length === 1 && i.folders === 1,
      view: (p, prefs) => <TreeView root={p[0]} prefs={prefs} />,
    },
    {
      id: "project-inspector",
      section: "Developer Tools",
      title: "Project Inspector",
      icon: Icon.BarChart,
      keywords: ["loc", "lines of code", "dependencies", "languages"],
      applies: (i) => i.paths.length === 1 && i.folders === 1,
      view: (p, prefs) => <ProjectView root={p[0]} prefs={prefs} />,
    },
    {
      id: "checksum-manifest",
      section: "Developer Tools",
      title: "Checksum Manifest",
      icon: Icon.CheckList,
      keywords: ["sha256sums", "verify"],
      view: (p, prefs) => <ManifestView paths={p} prefs={prefs} />,
    },
    {
      id: "quick-look",
      section: "Clipboard",
      title: "Quick Look",
      icon: Icon.Eye,
      keywords: ["preview"],
      view: (p) => <QuickLookView paths={p} />,
    },
    {
      id: "tags",
      section: "File Management",
      title: "Tags…",
      icon: Icon.Tag,
      keywords: ["label", "color", "finder tag"],
      view: (p, prefs) => <TagsView paths={p} prefs={prefs} />,
    },
    {
      id: "dates",
      section: "File Management",
      title: "Change Dates…",
      icon: Icon.Calendar,
      keywords: ["created", "modified", "timestamp"],
      view: (p, prefs) => <DatesForm paths={p} prefs={prefs} />,
    },
    {
      id: "comment",
      section: "File Management",
      title: "Finder Comment…",
      icon: Icon.SpeechBubble,
      keywords: ["note", "get info"],
      applies: (i) => i.paths.length === 1,
      view: (p, prefs) => <CommentGate path={p[0]} prefs={prefs} />,
    },
    {
      id: "alias",
      section: "File Management",
      title: "Make Alias",
      icon: Icon.Link,
      keywords: ["shortcut"],
      run: (p, prefs) => createLinks(p, "alias", prefs),
    },
    {
      id: "symlink",
      section: "Developer Tools",
      title: "Make Symbolic Link",
      icon: Icon.Link,
      keywords: ["ln", "symlink"],
      run: (p, prefs) => createLinks(p, "symlink", prefs),
    },
    {
      id: "airdrop",
      section: "Clipboard",
      title: "Reveal for AirDrop",
      icon: Icon.Wifi,
      keywords: ["share", "send"],
      run: (p) => revealForAirDrop(p),
    },
  ];
}
