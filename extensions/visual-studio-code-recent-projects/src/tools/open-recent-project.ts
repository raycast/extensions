import { open } from "@raycast/api";
import { fileURLToPath } from "url";
import { getRecentEntries } from "../lib/db";
import { listProjects } from "../lib/projects";
import { isWin } from "../lib/utils";
import { getBuildNamePreference, getBuildScheme } from "../lib/vscode";
import { getEditorApplication } from "../utils/editor";

type Input = {
  /** Exact URI returned by list-recent-projects. Ask the user to choose if multiple projects match. */
  uri: string;
};

export default async function openRecentProject({ uri }: Input) {
  const project = listProjects(await getRecentEntries()).find((project) => project.uri === uri);
  if (!project) throw new Error("Choose an available project from the recent projects list.");

  const editor = getBuildNamePreference();
  if (project.uri.startsWith("vscode-remote://")) {
    const remoteUrl = new URL(project.uri.replace("vscode-remote://", `${getBuildScheme()}://vscode-remote/`));
    remoteUrl.searchParams.set("windowId", "_blank");
    await open(remoteUrl.href);
  } else {
    const app = await getEditorApplication(editor);
    if (!app) throw new Error(`Could not find ${editor}.`);
    await open(isWin ? fileURLToPath(project.uri) : project.uri, app);
  }

  return { opened: true, name: project.name, editor };
}
