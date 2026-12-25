import { closeMainWindow, open, showToast, Toast, type Application } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { spawn } from "child_process";
import { existsSync } from "fs";
import path from "path";
import type { Project, RemoteTarget } from "../core/project";
import { projectDirectory, sshTargetHost } from "../core/project";
import { recordProjectOpen, type UsageStore } from "../core/usage";
import { sourceById, sourceForApplication } from "../sources";
import { remoteUriForScheme } from "../lib/editor-paths";
import { launchTerminal } from "../lib/terminal";

/**
 * Opens a project in the configured editor and records the opening so the
 * project ranks higher next time. Returns the updated usage store, or
 * `undefined` when nothing was opened.
 *
 * Local folders are handed to the app as a path; remote workspaces are reopened
 * through the editor's URL scheme (`vscode://vscode-remote/…`), or through the
 * Winc CLI, which is the only way Winc accepts a remote target.
 */
export async function openProjectInEditor(project: Project, editor?: Application): Promise<UsageStore | undefined> {
  if (!(await ensureProjectExists(project))) {
    return undefined;
  }

  const opened = project.remote ? await openRemoteWorkspace(project, editor) : await openPath(project.path, editor);

  if (!opened) {
    return undefined;
  }

  const usage = await recordProjectOpen(project.id);
  await closeMainWindow({ clearRootSearch: true });

  return usage;
}

/** Opens the project in both the editor and the terminal (local projects only). */
export async function openProjectInEditorAndTerminal(
  project: Project,
  editor: Application | undefined,
  terminal: Application | undefined,
): Promise<UsageStore | undefined> {
  if (!(await ensureProjectExists(project))) {
    return undefined;
  }

  const openedInTerminal = project.remote ? false : await openPathInTerminal(projectDirectory(project), terminal);
  const openedInEditor = project.remote
    ? await openRemoteWorkspace(project, editor)
    : await openPath(project.path, editor);

  if (!openedInTerminal && !openedInEditor) {
    return undefined;
  }

  const usage = await recordProjectOpen(project.id);
  await closeMainWindow({ clearRootSearch: true });

  return usage;
}

export async function ensureProjectExists(project: Project): Promise<boolean> {
  if (project.remote || existsSync(project.path)) {
    return true;
  }

  await showToast({
    style: Toast.Style.Failure,
    title: "Project no longer exists",
    message: project.displayPath,
  });

  return false;
}

/** Last resort when neither the target app nor the discovering source is known. */
const FALLBACK_URL_SCHEME = "vscode";

/**
 * Reopens a remote workspace. Winc is the exception: it registers no URL scheme
 * for remote work, so the target has to go through its CLI.
 */
async function openRemoteWorkspace(project: Project, editor?: Application): Promise<boolean> {
  if (!project.remote) {
    return false;
  }

  const source = sourceForApplication(editor) ?? sourceById(project.sources[0] ?? "");
  if (source?.id === "winc") {
    return openWincRemote(project.remote, editor);
  }

  return openPath(remoteTarget(project, editor), remoteApplication(editor));
}

/**
 * `winc ssh://host/path` is the documented way to reopen a remote folder: the
 * app hands the target to the instance that is already running.
 */
async function openWincRemote(remote: RemoteTarget, editor?: Application): Promise<boolean> {
  const executable = wincExecutable(editor);
  if (!executable) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open remote project",
      message: "The Winc application could not be found. Pick it as the editor in the extension settings.",
    });
    return false;
  }

  const target = sshTarget(remote);
  const launched = await launch(executable, [target]);
  if (!launched) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open remote project",
      message: `Could not run ${executable} with ${target}.`,
    });
  }

  return launched;
}

/** Path of the Winc executable inside the app bundle; the app itself on Windows. */
function wincExecutable(application?: Application): string | undefined {
  const bundle = application?.path ?? (process.platform === "darwin" ? "/Applications/Winc.app" : undefined);
  if (!bundle) {
    return undefined;
  }

  const executable = process.platform === "darwin" ? path.join(bundle, "Contents", "MacOS", "winc") : bundle;
  return existsSync(executable) ? executable : undefined;
}

/**
 * `ssh-remote+host` and the remote path back into the `ssh://host/path` Winc
 * expects. The host goes through the same decoding the display path uses: some
 * builds store the SSH details hex-encoded, and Winc cannot connect to that.
 */
function sshTarget(remote: RemoteTarget): string {
  return `ssh://${sshTargetHost(remote.authority)}${remote.path}`;
}

/**
 * Starts a process and resolves once it exists, without waiting for it to exit:
 * Winc keeps running after the target has been handed over.
 */
function launch(executable: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(executable, args, { detached: true, stdio: "ignore" });
    child.once("error", () => resolve(false));
    child.once("spawn", () => {
      child.unref();
      resolve(true);
    });
  });
}

/**
 * Remote workspaces can only be reopened by an editor that knows the remote
 * host, so prefer the build of the chosen app and fall back to the editor the
 * project was discovered in. Winc has no remote URL scheme, so its scheme is
 * never used to build one.
 */
function remoteTarget(project: Project, editor?: Application): string {
  const discovered = sourceById(project.sources[0] ?? "");
  const scheme =
    sourceForApplication(editor)?.app?.urlScheme ??
    (discovered && discovered.id !== "winc" ? discovered.app?.urlScheme : undefined) ??
    FALLBACK_URL_SCHEME;

  return remoteUriForScheme(project.remote?.uri ?? "", scheme);
}

/**
 * macOS hands a URL to the chosen application directly. On Windows the URL has
 * to go through the registered protocol handler, so the application is left out
 * rather than passed along as an argument.
 */
function remoteApplication(editor?: Application): Application | undefined {
  return process.platform === "win32" ? undefined : editor;
}

async function openPathInTerminal(directory: string, terminal?: Application): Promise<boolean> {
  try {
    await launchTerminal(directory, terminal);
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Could not open terminal" });
    return false;
  }
}

async function openPath(projectTarget: string, application?: Application): Promise<boolean> {
  try {
    await open(projectTarget, application);
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Could not open project" });
    return false;
  }
}
