// What both commands share: the preferences, the projects and workspaces lists, the pins, a project's actions, and the
// view shown when there is no Eidos on this machine (Raycast Extension REQ14).
import { Action, getPreferenceValues, Icon, Image, Keyboard, List, open } from "@raycast/api";
import { showFailureToast, useCachedPromise, useLocalStorage } from "@raycast/utils";
import { spawn } from "node:child_process";
import { appBinary, EidosError } from "./lib/eidos";
import { DOWNLOAD_URL, openLink } from "./lib/links";
import { projectIcon, workspaceIcon, type LookIcon } from "./lib/look-icon";
import { canMovePin, movePin, togglePin } from "./lib/pins";
import { appDataDir, knownProjects, type Project } from "./lib/projects";
import { knownWorkspaces, type Workspace } from "./lib/workspaces";

export function preferences(): Preferences {
  return getPreferenceValues<Preferences>();
}

// A project's or a workspace's own look as a row's icon (REQ1), drawn as the row is, so the cached lists stay small.
function asImage(icon: LookIcon): Image.ImageLike {
  if (icon.kind === "file") return { source: icon.file, mask: Image.Mask.RoundedRectangle };
  return { source: { light: icon.light, dark: icon.dark } };
}

// a list cached by a version from before looks has none until it is read again
const noLook = (name: string) => ({ name, icon: null, color: null, image: null });

export function projectImage(project: Project): Image.ImageLike {
  return asImage(projectIcon(project.look ?? noLook(project.name)));
}

export function workspaceImage(workspace: Workspace): Image.ImageLike {
  return asImage(workspaceIcon(workspace.look ?? noLook(workspace.name)));
}

// The folders the person added in Project Folders, beside the app's recent projects and the projects folder.
export function useProjectFolders() {
  const { value, setValue, isLoading } = useLocalStorage<string[]>("project-folders", []);
  return { folders: value ?? [], setFolders: setValue, isLoading };
}

export function useProjects() {
  const { folders, isLoading: foldersLoading } = useProjectFolders();
  const { includeRecent } = preferences();
  const projects = useCachedPromise(
    async (extra: string[], includeRecent: boolean) => knownProjects({ extraFolders: extra, includeRecent }),
    [folders, includeRecent !== false],
    {
      keepPreviousData: true,
      execute: !foldersLoading,
    },
  );
  return { ...projects, isLoading: projects.isLoading || foldersLoading };
}

// The workspaces Eidos MD knows (REQ1), hidden with the recent projects when the person turns those off.
export function useWorkspaces() {
  const { includeRecent } = preferences();
  return useCachedPromise(
    async (included: boolean) => (included ? knownWorkspaces(appDataDir()) : ([] as Workspace[])),
    [includeRecent !== false],
    { keepPreviousData: true },
  );
}

// The pinned projects and workspaces, by their paths in pin order, kept in Raycast alone (REQ15).
export function usePins() {
  const { value, setValue, isLoading } = useLocalStorage<string[]>("pins", []);
  // loading only until the first read: saving a pin reads them again, with the ones held still good
  return { pins: value ?? [], setPins: setValue, isLoading: isLoading && value === undefined };
}

// The app opens a project or a workspace file as it opens a folder handed to it (The Desktop App REQ25), which every
// version of it does: on macOS by the app's name, on Windows by its binary, which hands it to the copy already running.
// Without the binary, a project opens by its link and a workspace file by the app the system gives its kind of file.
async function openInApp(target: string, fallback: string): Promise<void> {
  try {
    if (process.platform === "darwin") {
      await open(target, "Eidos MD");
      return;
    }
    const binary = await appBinary();
    if (binary) {
      spawn(binary, [target], { detached: true, stdio: "ignore", windowsHide: false }).unref();
      return;
    }
    await open(fallback);
  } catch (cause) {
    await showFailureToast(cause, { title: "Eidos MD did not open" });
  }
}

export async function openProject(root: string): Promise<void> {
  await openInApp(root, openLink(root));
}

// By its file, not by a workspace link, which an app from before those links ignores without a word.
export async function openWorkspace(file: string): Promise<void> {
  await openInApp(file, file);
}

export async function openPage(root: string, route: string): Promise<void> {
  try {
    await open(openLink(root, route));
  } catch (cause) {
    await showFailureToast(cause, { title: "Eidos MD did not open" });
  }
}

export function OpenInEditor(props: { path: string; title?: string }) {
  const { editor } = preferences();
  const title = props.title ?? "Open in Editor";
  if (editor)
    return (
      <Action.Open
        title={`${title} (${editor.name})`}
        target={props.path}
        application={editor.path}
        icon={Icon.Code}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
    );
  return <Action.OpenWith title={title} path={props.path} shortcut={Keyboard.Shortcut.Common.OpenWith} />;
}

export function FileActions(props: { path: string }) {
  return (
    <>
      <Action.ShowInFinder
        path={props.path}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "f" },
          Windows: { modifiers: ["ctrl", "shift"], key: "f" },
        }}
      />
      <Action.CopyToClipboard title="Copy Path" content={props.path} shortcut={Keyboard.Shortcut.Common.CopyPath} />
    </>
  );
}

export function ProjectQuicklink(props: { project: Project }) {
  return (
    <Action.CreateQuicklink
      title="Create Quicklink to Project"
      quicklink={{ name: `Open ${props.project.name}`, link: openLink(props.project.root) }}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "l" },
        Windows: { modifiers: ["ctrl", "shift"], key: "l" },
      }}
    />
  );
}

export function WorkspaceQuicklink(props: { workspace: Workspace }) {
  return (
    <Action.CreateQuicklink
      title="Create Quicklink to Workspace"
      quicklink={{
        name: `Open ${props.workspace.name}`,
        link: props.workspace.file,
        // on Windows the file opens in the app its kind of file is given to, which Eidos MD's installer sets
        application: process.platform === "darwin" ? "Eidos MD" : undefined,
      }}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "l" },
        Windows: { modifiers: ["ctrl", "shift"], key: "l" },
      }}
    />
  );
}

// Pin or Unpin on every row, and on a pinned one Move Up and Move Down among the pins as shown (REQ2), each offered
// only where it does something.
export function PinActions(props: {
  target: string;
  pins: string[];
  shown: string[];
  setPins: (pins: string[]) => Promise<void>;
}) {
  const { target, pins, shown, setPins } = props;
  const pinned = pins.includes(target);
  return (
    <>
      <Action
        title={pinned ? "Unpin" : "Pin"}
        icon={pinned ? Icon.PinDisabled : Icon.Pin}
        shortcut={Keyboard.Shortcut.Common.Pin}
        onAction={() => setPins(togglePin(pins, target))}
      />
      {pinned && canMovePin(shown, target, -1) ? (
        <Action
          title="Move up"
          icon={Icon.ArrowUp}
          shortcut={Keyboard.Shortcut.Common.MoveUp}
          onAction={() => setPins(movePin(pins, shown, target, -1))}
        />
      ) : null}
      {pinned && canMovePin(shown, target, 1) ? (
        <Action
          title="Move Down"
          icon={Icon.ArrowDown}
          shortcut={Keyboard.Shortcut.Common.MoveDown}
          onAction={() => setPins(movePin(pins, shown, target, 1))}
        />
      ) : null}
    </>
  );
}

// Neither the app nor the CLI on this machine, or a CLI that would not run.
export function NoEidos(props: { error: unknown }) {
  const missing = props.error instanceof EidosError && props.error.missing;
  const message = props.error instanceof Error ? props.error.message : String(props.error);
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={missing ? "Eidos MD is not on this computer" : "eidos could not read this project"}
      description={
        missing
          ? "Install Eidos MD to open and search your projects, or set where eidos is in this extension's preferences."
          : message
      }
      actions={missing ? <DownloadAction /> : undefined}
    />
  );
}

export function DownloadAction() {
  return <Action.OpenInBrowser title="Download Eidos MD" url={DOWNLOAD_URL} />;
}

export function relativeTime(iso: string | null): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const minutes = Math.round((Date.now() - at.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return at.toLocaleDateString();
}
