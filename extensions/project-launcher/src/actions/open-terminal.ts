import { closeMainWindow, showToast, Toast, type Application } from "@raycast/api";
import { projectDirectory, type Project } from "../core/project";
import { recordProjectOpen, type UsageStore } from "../core/usage";
import { launchTerminal } from "../lib/terminal";
import { ensureProjectExists } from "./open-editor";

/**
 * Opens a terminal window in the project directory. Terminals such as Terminal,
 * iTerm, Warp, Ghostty and WezTerm all accept a directory argument. For a
 * single-file project the containing folder is used.
 */
export async function openProjectInTerminal(project: Project, terminal?: Application): Promise<UsageStore | undefined> {
  if (!(await ensureProjectExists(project))) {
    return undefined;
  }

  if (project.remote) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Remote project",
      message: "A remote workspace has no local directory to open a terminal in.",
    });
    return undefined;
  }

  try {
    await launchTerminal(projectDirectory(project), terminal);
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open terminal",
      message: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }

  const usage = await recordProjectOpen(project.id);
  await closeMainWindow({ clearRootSearch: true });

  return usage;
}
