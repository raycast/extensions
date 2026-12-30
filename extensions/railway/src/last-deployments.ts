import { RecentDeployment, fetchProjects, fetchRecentDeployments } from "./railway";
import { readStarredProjectIds } from "./utils";

const maxStarredProjects = 10;
const maxRecentProjects = 5;
const maxDeployments = 10;

export async function fetchLastDeploys(): Promise<RecentDeployment[]> {
  const [projects, starredIds] = await Promise.all([fetchProjects(), readStarredProjectIds()]);
  const starred = starredIds.filter((id) => projects.some((p) => p.id === id)).slice(0, maxStarredProjects);
  const projectIds = starred.length ? starred : projects.slice(0, maxRecentProjects).map((p) => p.id);
  return (await fetchRecentDeployments(projectIds)).slice(0, maxDeployments);
}
