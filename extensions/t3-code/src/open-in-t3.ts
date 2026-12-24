import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";
import {
  Toast,
  closeMainWindow,
  getSelectedFinderItems,
  showHUD,
  showToast,
} from "@raycast/api";
import {
  PaletteThread,
  T3Error,
  createEmptyThread,
  createProject,
  errorMessage,
  findProjectForPath,
  focusThread,
  getProtocolVersion,
  getShell,
  inheritedSettings,
  launchApp,
  latestActiveThread,
  modelChoices,
  unarchiveProject,
  withServerRpc,
} from "./t3";
import { RpcConnection } from "./rpc";

const run = promisify(execFile);

const FRONT_FINDER_FOLDER = `
tell application "Finder"
  if (count of Finder windows) > 0 then
    return POSIX path of (target of front Finder window as alias)
  end if
end tell`;

type FinderTarget = {
  folder: string;
  /** True when the path came from a selected file, so an enclosing project can match. */
  fromFile: boolean;
};

/** Reads the selected Finder folder (or a selected file's parent folder), falling back
 * to the frontmost Finder window's open directory when nothing is highlighted. */
async function resolveFinderTarget(): Promise<FinderTarget | undefined> {
  try {
    const items = await getSelectedFinderItems();
    for (const item of items) {
      try {
        const info = await stat(item.path);
        return info.isDirectory()
          ? { folder: resolve(item.path), fromFile: false }
          : { folder: resolve(dirname(item.path)), fromFile: true };
      } catch {
        // skip vanished or unreadable selection entries
      }
    }
    if (items.length) return undefined;
  } catch {
    // Finder may not be frontmost or have no selection; fall back to its front window.
  }

  try {
    const { stdout } = await run("/usr/bin/osascript", [
      "-e",
      FRONT_FINDER_FOLDER,
    ]);
    const folder = stdout.replace(/\n$/, "");
    if (folder) {
      const info = await stat(folder);
      if (info.isDirectory()) {
        return { folder: resolve(folder), fromFile: false };
      }
    }
  } catch {
    // No Finder window open, or the window is on a virtual location like Recents.
  }

  return undefined;
}

export default async function Command() {
  const target = await resolveFinderTarget();
  if (!target) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No folder found in Finder",
      message:
        "Select a folder or file in Finder, or open a Finder window first.",
    });
    return;
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Opening in T3 Code",
  });

  let threadToOpen: PaletteThread;
  try {
    const snapshot = await getShell();
    let project = await findProjectForPath(snapshot.projects, target.folder, {
      matchEnclosing: target.fromFile,
    });
    const existingThread = project
      ? latestActiveThread(snapshot, project.id)
      : undefined;

    const needsMutation = !project || project.archivedAt || !existingThread;

    const runMutations = async (rpc?: RpcConnection) => {
      if (!project) {
        toast.title = "Adding project to T3 Code";
        project = await createProject({ workspaceRoot: target.folder }, rpc);
      } else if (project.archivedAt) {
        await unarchiveProject(project.id, rpc);
      }

      if (existingThread) {
        return {
          id: existingThread.id,
          title: existingThread.title,
          projectTitle: project.title,
          branch: existingThread.branch,
        } satisfies PaletteThread;
      }

      const fallbackModel = (await modelChoices(snapshot))[0]?.selection;
      const inherited = inheritedSettings(snapshot, project.id, fallbackModel);
      if (!inherited.modelSelection) {
        return undefined;
      }

      const projectId = project.id;
      const hasPriorSettings = snapshot.threads.some(
        (thread) =>
          thread.projectId === projectId &&
          !thread.deletedAt &&
          thread.modelSelection,
      );

      toast.title = "Creating thread";
      const created = await createEmptyThread(
        {
          projectId: project.id,
          modelSelection: inherited.modelSelection,
          runtimeMode: hasPriorSettings
            ? inherited.runtimeMode
            : "approval-required",
        },
        rpc,
      );
      return {
        id: created.id,
        title: created.title,
        projectTitle: project.title,
        branch: null,
      } satisfies PaletteThread;
    };

    const resolved =
      needsMutation && (await getProtocolVersion()) >= 2
        ? await withServerRpc((rpc) => runMutations(rpc))
        : await runMutations();

    if (!resolved) {
      await toast.hide();
      await closeMainWindow();
      await launchApp();
      await showHUD("Enable a T3 Code provider to start a thread");
      return;
    }
    threadToOpen = resolved;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    if (error instanceof T3Error && error.kind === "unreachable") {
      toast.title = "T3 Code is not running";
      toast.message = error.message;
      toast.primaryAction = {
        title: "Launch T3 Code",
        onAction: async (activeToast) => {
          await launchApp();
          await activeToast.hide();
        },
      };
    } else {
      toast.title = "Could not open folder in T3 Code";
      toast.message = errorMessage(error);
    }
    return;
  }

  await toast.hide();
  await closeMainWindow();
  try {
    const outcome = await focusThread(threadToOpen);
    if (outcome === "ambiguous") {
      await showHUD(
        "Opened in T3 Code - several threads match, pick it in the palette",
      );
    } else if (outcome === "unfocused") {
      await showHUD(
        "Opened in T3 Code - app lost focus, pick the thread in its palette",
      );
    }
  } catch (focusError) {
    await showHUD(`Could not focus T3 Code: ${errorMessage(focusError)}`);
  }
}
