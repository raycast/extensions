import { randomUUID } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import {
  Toast,
  closeMainWindow,
  getSelectedFinderItems,
  showHUD,
  showToast,
} from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import {
  T3Error,
  activeThreads,
  dispatch,
  errorMessage,
  focusThread,
  getProtocolVersion,
  getShell,
  inheritedSettings,
  launchApp,
  modelChoices,
  openServerRpc,
  threadTimestamp,
} from "./t3";

async function finderTarget() {
  const [item] = await getSelectedFinderItems().catch(() => []);
  const path =
    item?.path ??
    (await runAppleScript(`
    tell application "Finder"
      if (count of Finder windows) > 0 then return POSIX path of (target of front Finder window as alias)
    end tell
  `));
  if (!path) throw new Error("Select a file or open a folder in Finder.");
  const directory = (await stat(path)).isDirectory();
  return {
    folder: await realpath(directory ? path : dirname(path)),
    directory,
  };
}

async function threadForFolder() {
  const { folder, directory } = await finderTarget();
  const snapshot = await getShell();
  const projects = await Promise.all(
    snapshot.projects
      .filter((p) => !p.deletedAt)
      .map(async (project) => ({
        project,
        root: await realpath(project.workspaceRoot).catch(() =>
          resolve(project.workspaceRoot),
        ),
      })),
  );
  // Only files can match a parent project. A selected subfolder is its own workspace.
  const project = projects
    .filter(
      ({ root }) =>
        root === folder ||
        (!directory && folder.startsWith(root === "/" ? "/" : root + "/")),
    )
    .sort(
      (a, b) =>
        b.root.length - a.root.length ||
        Number(!!a.project.archivedAt) - Number(!!b.project.archivedAt),
    )[0]?.project;
  const latest = activeThreads(snapshot)
    .filter((thread) => thread.projectId === project?.id)
    .sort((a, b) => threadTimestamp(b) - threadTimestamp(a))[0];
  const projectTitle = project?.title ?? (basename(folder) || folder);
  const rpc =
    (!latest || project?.archivedAt) && (await getProtocolVersion()) >= 2
      ? await openServerRpc()
      : undefined;
  try {
    let projectId = project?.id ?? randomUUID();
    if (!project) {
      const create = {
        type: "project.create",
        commandId: randomUUID(),
        projectId,
        title: projectTitle,
        workspaceRoot: folder,
      };
      if (rpc) {
        projectId = (await rpc.call<{ id: string }>("projects.mutate", create))
          .id;
      } else {
        await dispatch({ ...create, createdAt: new Date().toISOString() });
      }
    } else if (project.archivedAt && rpc) {
      await rpc.call("projects.mutate", {
        type: "project.update",
        commandId: randomUUID(),
        projectId,
        archived: false,
      });
    }
    if (latest) return { ...latest, projectTitle };

    const settings = inheritedSettings(snapshot, projectId);
    const modelSelection =
      settings.modelSelection ?? (await modelChoices(snapshot))[0]?.selection;
    if (!modelSelection)
      throw new Error("Enable a T3 Code provider to start a thread.");
    const hasHistory = snapshot.threads.some(
      (t) => t.projectId === projectId && !t.deletedAt && t.modelSelection,
    );
    const thread = {
      type: "thread.create",
      commandId: randomUUID(),
      threadId: randomUUID(),
      projectId,
      title: "New thread",
      modelSelection,
      runtimeMode: hasHistory ? settings.runtimeMode : "approval-required",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
    };
    if (rpc) {
      await rpc.call("orchestration.dispatchCommand", {
        ...thread,
        createdBy: "user",
        creationSource: "web",
      });
    } else {
      await dispatch({ ...thread, createdAt: new Date().toISOString() });
    }
    return {
      id: thread.threadId,
      title: thread.title,
      branch: null,
      projectTitle,
    };
  } finally {
    rpc?.close();
  }
}

export default async function Command() {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Opening in T3 Code",
  });
  try {
    const thread = await threadForFolder();
    await toast.hide();
    await closeMainWindow();
    if ((await focusThread(thread)) !== "opened") {
      await showHUD("Select the thread in the T3 Code palette");
    }
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open folder in T3 Code",
      message: errorMessage(error),
      primaryAction:
        error instanceof T3Error && error.kind === "unreachable"
          ? { title: "Launch T3 Code", onAction: launchApp }
          : undefined,
    });
  }
}
