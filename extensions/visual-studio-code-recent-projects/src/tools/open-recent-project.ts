import { Tool } from "@raycast/api";
import { getRecentEntries } from "../lib/db";
import { getRemoteProjectUrl, openLocalProject, openRemoteProjectInWindows } from "../lib/open-project";
import { closeOtherWindows } from "../lib/preferences";
import { listProjects } from "../lib/projects";
import { isMac, isRemoteWorkspaceEntry, isWin } from "../lib/utils";
import { getBuildNamePreference } from "../lib/vscode";
import { getEditorApplication, openUrlInEditor } from "../utils/editor";

type Input = {
  /** Exact URI returned by list-recent-projects. Ask the user to choose if multiple projects match. */
  uri: string;
};

async function getRecentProject(uri: string) {
  const entries = await getRecentEntries();
  const project = listProjects(entries).find((project) => project.uri === uri);
  if (!project) throw new Error("Choose an available project from the recent projects list.");
  return { entries, project, isRemote: project.uri.startsWith("vscode-remote://") };
}

export const confirmation: Tool.Confirmation<Input> = async ({ uri }) => {
  const { project, isRemote } = await getRecentProject(uri);
  const editor = getBuildNamePreference();
  let message = `Open ${project.name} in ${editor}?`;
  if (closeOtherWindows) {
    message +=
      isRemote || (!isWin && !isMac)
        ? " This may reuse an existing editor window."
        : " This will close other editor windows.";
  }
  return { message, info: [{ name: "Project URI", value: project.uri }] };
};

export default async function openRecentProject({ uri }: Input) {
  const { entries, project, isRemote } = await getRecentProject(uri);
  const editor = getBuildNamePreference();
  if (isRemote) {
    if (!isMac) {
      const workspace = entries.some(
        (entry) => entry && isRemoteWorkspaceEntry(entry) && entry.workspace?.configPath === project.uri,
      );
      openRemoteProjectInWindows(project.uri, workspace, closeOtherWindows);
    } else {
      await openUrlInEditor(getRemoteProjectUrl(project.uri, closeOtherWindows), editor);
    }
  } else {
    const app = await getEditorApplication(editor);
    if (!app && (isWin || isMac)) throw new Error(`Could not find ${editor}.`);
    await openLocalProject(project.uri, app, closeOtherWindows);
  }

  return { opened: true, name: project.name, editor };
}
