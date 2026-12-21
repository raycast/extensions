import { containerPath, containersById, loadContainers, openContainers } from "../data";

/** Lists the user's active areas, projects and subprojects in init.Tasks, with their ids. */
export default async function tool() {
  const containers = await loadContainers();
  const map = containersById(containers);
  return openContainers(containers).map((c) => ({
    id: c.id,
    kind: c.kind,
    name: c.name,
    path: containerPath(c.id, map),
  }));
}
