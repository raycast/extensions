import { GitLocation } from "../git/location";
import { IndexedItem, itemFolder, itemName } from "../index/snapshot";
import { VsInstallation } from "../vs/vswhere";
import { Tools } from "./tools";

/** What placeholders and actions need to know about the chosen item. */
export interface LaunchContext {
  path: string;
  /** The item's folder (a folder item is its own folder). */
  dir: string;
  /** The worktree root in git, else {@link dir}. */
  worktree: string;
  name: string;
  /** Repo name; "" outside git. */
  repo: string;
  /** Branch; "" outside git and on a detached HEAD. */
  branch: string;
  isFolder: boolean;
  inGit: boolean;
}

export function launchContext(item: Pick<IndexedItem, "path" | "kind">, location?: GitLocation): LaunchContext {
  const dir = itemFolder(item);
  return {
    path: item.path,
    dir,
    worktree: location?.worktreeRoot ?? dir,
    name: itemName(item),
    repo: location?.repoName ?? "",
    branch: location?.branch ?? "",
    isFolder: item.kind === "folder",
    inGit: location !== undefined,
  };
}

/** How to start something. */
export interface LaunchSpec {
  /** The program to run; with {@link shell}, the file or folder to open. */
  file: string;
  /**
   * Arguments: a list, quoted for the platform when started, or a command line exactly as
   * written in grove.json (passed as is on Windows, split like a POSIX shell on macOS).
   */
  args: readonly string[] | string;
  /** Working folder; ignored when it does not exist. */
  cwd?: string;
  /** Open {@link file} the way the OS does: file associations, Explorer or Finder. */
  shell?: boolean;
  /** With {@link shell}: open it in this application (macOS app bundle path or name). */
  app?: string;
  /** Windows: start elevated, through the UAC prompt. */
  admin?: boolean;
}

export type LaunchActionKind =
  | "open"
  | "rule"
  | "visualStudio"
  | "rider"
  | "explorer"
  | "terminal"
  | "vsCode"
  | "runAsAdmin"
  | "copyPath"
  | "copyBranch";

export interface LaunchAction {
  kind: LaunchActionKind;
  title: string;
  /** What to start; missing for the copy actions. */
  spec?: LaunchSpec;
  /** Text the copy actions put on the clipboard. */
  copyText?: string;
  /** The installation a Visual Studio action opens the solution in. */
  visualStudio?: VsInstallation;
  /** Set when running the action counts as launching the item (launch history). */
  historyPath?: string;
}

/** The machine's tools, as far as planning actions is concerned. */
export interface LaunchEnvironment {
  platform: NodeJS.Platform;
  /** Visual Studio installations, newest first (Windows). */
  visualStudios: readonly VsInstallation[];
  /** The "Preferred Visual Studio" preference: "newest", a major version or an instanceId. */
  preferredVisualStudio?: string;
  tools: Tools;
}
