import { open } from "@raycast/api";
import { getRecentEntries } from "../lib/db";
import { getRemoteProjectUrl, openLocalProject, openRemoteProjectInWindows } from "../lib/open-project";
import { closeOtherWindows } from "../lib/preferences";
import { listProjects } from "../lib/projects";
import { isRemoteWorkspaceEntry, isWin } from "../lib/utils";
import { getBuildNamePreference } from "../lib/vscode";
import { getEditorApplication } from "../utils/editor";

type Input = {
  /** Exact URI returned by list-recent-projects. Ask the user to choose if multiple projects match. */
  uri: string;
};

export default async function openRecentProject({ uri }: Input) {
  const entries = await getRecentEntries();
  const project = listProjects(entries).find((project) => project.uri === uri);
  if (!project) throw new Error("Choose an available project from the recent projects list.");

  const editor = getBuildNamePreference();
  if (project.uri.startsWith("vscode-remote://")) {
    if (isWin) {
      const workspace = entries.some(
        (entry) => entry && isRemoteWorkspaceEntry(entry) && entry.workspace?.configPath === project.uri,
      );
      openRemoteProjectInWindows(project.uri, workspace, closeOtherWindows);
    } else {
      await open(getRemoteProjectUrl(project.uri, closeOtherWindows));
    }
  } else {
    const app = await getEditorApplication(editor);
    if (!app) throw new Error(`Could not find ${editor}.`);
    await openLocalProject(project.uri, app, closeOtherWindows);
  }

  return { opened: true, name: project.name, editor };
}
