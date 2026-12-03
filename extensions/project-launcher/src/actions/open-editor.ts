import { closeMainWindow, open, showToast, Toast, type Application } from "@raycast/api";
import { existsSync } from "fs";
import type { Project } from "../core/project";
import { projectDirectory } from "../core/project";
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
 * through the editor's URL scheme (`vscode://vscode-remote/…`).
 */
export async function openProjectInEditor(project: Project, editor?: Application): Promise<UsageStore | undefined> {
  if (!(await ensureProjectExists(project))) {
    return undefined;
  }

  const opened = project.remote
    ? await openPath(remoteTarget(project, editor), remoteApplication(editor))
    : await openPath(project.path, editor);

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
    ? await openPath(remoteTarget(project, editor), remoteApplication(editor))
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
 * Remote workspaces can only be reopened by an editor that knows the remote
 * host, so prefer the build of the chosen app and fall back to the editor the
 * project was discovered in.
 */
function remoteTarget(project: Project, editor?: Application): string {
  const scheme =
    sourceForApplication(editor)?.app?.urlScheme ??
    sourceById(project.sources[0] ?? "")?.app?.urlScheme ??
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
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open terminal",
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

async function openPath(projectTarget: string, application?: Application): Promise<boolean> {
  try {
    await open(projectTarget, application);
    return true;
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open project",
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}
