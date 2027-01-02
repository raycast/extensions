import { closeMainWindow, showInFinder } from "@raycast/api";
import type { Project } from "../core/project";
import { ensureProjectExists } from "./open-editor";

/** Reveals the project folder in Finder (macOS) or File Explorer (Windows). */
export async function revealProjectInFinder(project: Project): Promise<void> {
  if (!(await ensureProjectExists(project)) || project.remote) {
    return;
  }

  await showInFinder(project.path);
  await closeMainWindow({ clearRootSearch: true });
}
