import type { ComponentType } from "react";
import AnalyzeFolder from "../../analyze-folder";
import AskFileKit from "../../ask-filekit";
import ChangeDates from "../../change-dates";
import Checksum from "../../checksum";
import ChecksumManifest from "../../checksum-manifest";
import CleanUpStorage from "../../clean-up-storage";
import CompareFiles from "../../compare-files";
import CompareSync from "../../compare-sync";
import CompressFiles from "../../compress-files";
import CopyFileContents from "../../copy-file-contents";
import CopyFilename from "../../copy-filename";
import CopyRelativePath from "../../copy-relative-path";
import CopyTo from "../../copy-to";
import CreateProject from "../../create-project";
import CutFiles from "../../cut-files";
import Diagnostics from "../../diagnostics";
import DirectoryTree from "../../directory-tree";
import Drives from "../../drives";
import DuplicateFiles from "../../duplicate-files";
import ExportProjectContext from "../../export-project-context";
import ExtractArchive from "../../extract-archive";
import FileInfo from "../../file-info";
import FindDuplicates from "../../find-duplicates";
import FinderWindows from "../../finder-windows";
import FormatData from "../../format-data";
import GoToFolder from "../../go-to-folder";
import ImportExportSettings from "../../import-export-settings";
import ManageFavoriteFolders from "../../manage-favorite-folders";
import ManageOrganizeRules from "../../manage-organize-rules";
import ManageTags from "../../manage-tags";
import ManageTemplates from "../../manage-templates";
import ManageWorkflows from "../../manage-workflows";
import MoveTo from "../../move-to";
import NewFromClipboard from "../../new-from-clipboard";
import NewFromClipboardAs from "../../new-from-clipboard-as";
import OpenInEditor from "../../open-in-editor";
import OpenInGitClient from "../../open-in-git-client";
import OpenInTerminal from "../../open-in-terminal";
import OperationHistory from "../../operation-history";
import PasteHere from "../../paste-here";
import ProjectInspector from "../../project-inspector";
import QuickLook from "../../quick-look";
import RunAutomations from "../../run-automations";
import RunWorkflow from "../../run-workflow";
import SearchInFiles from "../../search-in-files";
import SelectFiles from "../../select-files";
import SmartOrganize from "../../smart-organize";
import TransformText from "../../transform-text";
import UndoLastOperation from "../../undo-last-operation";
import BatchRename from "../../batch-rename";
import type { HubSection, HubTool } from "./ToolkitHub";

const view = (command: string, component: ComponentType<never>): HubTool => ({ command, view: component });
const run = (command: string, fn: (props: never) => unknown): HubTool => ({
  command,
  run: (props) => fn(props as never),
});

export interface Toolkit {
  command: string;
  title: string;
  sections: HubSection[];
}

/** The toolkits and the commands they group. Every command FileKit has is in Home, a toolkit or both. */
export const TOOLKITS: Toolkit[] = [
  {
    command: "organize-toolkit",
    title: "Organize Toolkit",
    sections: [
      {
        title: "Organize",
        tools: [
          view("smart-organize", SmartOrganize),
          view("batch-rename", BatchRename),
          view("manage-organize-rules", ManageOrganizeRules),
          view("select-files", SelectFiles),
        ],
      },
      {
        title: "Clean Up",
        tools: [
          view("find-duplicates", FindDuplicates),
          view("clean-up-storage", CleanUpStorage),
          view("analyze-folder", AnalyzeFolder),
        ],
      },
      { title: "Sync", tools: [view("compare-sync", CompareSync)] },
      { title: "Archive", tools: [run("compress-files", CompressFiles), run("extract-archive", ExtractArchive)] },
    ],
  },
  {
    command: "finder-toolkit",
    title: "Finder Toolkit",
    sections: [
      {
        title: "Go To",
        tools: [
          view("finder-windows", FinderWindows),
          view("go-to-folder", GoToFolder),
          view("manage-favorite-folders", ManageFavoriteFolders),
          view("drives", Drives),
        ],
      },
      {
        title: "Look",
        tools: [view("quick-look", QuickLook), view("file-info", FileInfo), view("checksum", Checksum)],
      },
      { title: "Tags & Dates", tools: [view("manage-tags", ManageTags), view("change-dates", ChangeDates)] },
      {
        title: "Copy & Move",
        tools: [
          view("copy-to", CopyTo),
          view("move-to", MoveTo),
          run("duplicate-files", DuplicateFiles),
          run("cut-files", CutFiles),
          run("paste-here", PasteHere),
        ],
      },
      {
        title: "Clipboard",
        tools: [
          run("copy-relative-path", CopyRelativePath),
          run("copy-filename", CopyFilename),
          run("copy-file-contents", CopyFileContents),
          run("new-from-clipboard", NewFromClipboard),
          view("new-from-clipboard-as", NewFromClipboardAs),
        ],
      },
    ],
  },
  {
    command: "developer-toolkit",
    title: "Developer Toolkit",
    sections: [
      {
        title: "Project",
        tools: [
          view("create-project", CreateProject),
          view("project-inspector", ProjectInspector),
          view("export-project-context", ExportProjectContext),
          view("directory-tree", DirectoryTree),
        ],
      },
      {
        title: "Files",
        tools: [
          view("format-data", FormatData),
          view("compare-files", CompareFiles),
          view("search-in-files", SearchInFiles),
          view("transform-text", TransformText),
          view("checksum-manifest", ChecksumManifest),
        ],
      },
      {
        title: "Open In",
        tools: [
          run("open-in-terminal", OpenInTerminal),
          run("open-in-editor", OpenInEditor),
          run("open-in-git-client", OpenInGitClient),
        ],
      },
    ],
  },
  {
    command: "automation-toolkit",
    title: "Workflows & Automation",
    sections: [
      {
        title: "Workflows",
        tools: [
          view("run-workflow", RunWorkflow),
          view("manage-workflows", ManageWorkflows),
          view("ask-filekit", AskFileKit),
          view("manage-templates", ManageTemplates),
          run("run-automations", RunAutomations),
        ],
      },
      {
        title: "History",
        tools: [view("operation-history", OperationHistory), run("undo-last-operation", UndoLastOperation)],
      },
      {
        title: "Settings",
        tools: [view("import-export-settings", ImportExportSettings), view("diagnostics", Diagnostics)],
      },
    ],
  },
];

export function toolkit(command: string): Toolkit {
  const t = TOOLKITS.find((x) => x.command === command);
  if (!t) throw new Error(`Unknown toolkit ${command}`);
  return t;
}
