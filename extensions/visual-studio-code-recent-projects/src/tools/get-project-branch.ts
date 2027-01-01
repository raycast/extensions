import { getRecentEntries } from "../lib/db";
import { getPinnedEntries } from "../lib/pinned";
import { listProjects } from "../lib/projects";
import { getGitBranch } from "../utils/git";

type Input = {
  /** Exact local project URI returned by list-recent-projects or list-pinned-projects. */
  uri: string;
};

export default async function getProjectBranch({ uri }: Input) {
  if (!uri.startsWith("file://")) throw new Error("Git branch lookup requires a local project.");

  const project =
    listProjects(getPinnedEntries()).find((project) => project.uri === uri) ??
    listProjects(await getRecentEntries()).find((project) => project.uri === uri);
  if (!project) throw new Error("Choose an available project from the recent or pinned projects list.");

  const branch = await getGitBranch(project.uri);
  return { name: project.name, branch: branch === "HEAD" ? null : branch, detached: branch === "HEAD" };
}
