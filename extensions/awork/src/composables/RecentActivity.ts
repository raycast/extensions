import { ActivityRef, readHistory, refKey } from "./ActivityHistory";
import { pages, Query, readList, WidgetSession } from "./WidgetData";

export type RecentOptions = Pick<
  Preferences.Widgets.RecentProjectsAndTasks,
  "show" | "activitySource" | "itemCount" | "includeClosed" | "includeCompleted"
>;
type Project = {
  id: string;
  name: string;
  projectKey?: string;
  isBillableByDefault?: boolean;
  updatedOn?: string;
};
type Task = {
  id: string;
  name: string;
  taskIdentifier?: string;
  typeOfWorkId?: string;
  projectId?: string;
  project?: Project;
  updatedOn?: string;
};
type Entry = {
  taskId?: string;
  projectId?: string;
  task?: { id: string; projectId?: string };
  project?: { id: string };
};
// Keep the cached widget snapshot small. Do not retain descriptions, notes or assignees.
export type RecentItem = ActivityRef & {
  name: string;
  key?: string;
  projectId?: string;
  projectName?: string;
  isBillable?: boolean;
  typeOfWorkId?: string;
  updatedOn?: string;
};

export async function recentActivity({ request, userId }: WidgetSession, options: RecentOptions) {
  const limit = Number(options.itemCount);
  // Resolve IDs in batches so deleted or inaccessible items disappear, and use current names and statuses.
  async function load(kind: ActivityRef["kind"], refs?: ActivityRef[]): Promise<RecentItem[]> {
    if (options.show !== "both" && options.show !== kind + "s") return [];
    const filters: string[] = [];
    const query: Query = { page: "1", pageSize: String(limit), orderby: "updatedOn desc" };
    if (refs) {
      const ids = refs.filter((ref) => ref.kind === kind).map((ref) => ref.id);
      if (!ids.length) return [];
      filters.push("id in (" + ids.map((id) => "guid'" + id + "'").join(",") + ")");
      query.pageSize = String(ids.length);
      delete query.orderby;
    }
    if (kind === "task" && !options.includeCompleted) filters.push("taskStatus/type ne 'done'");
    if (!options.includeClosed)
      filters.push(
        kind === "project"
          ? "projectStatus/type ne 'closed'"
          : "(projectId eq null or project/projectStatus/type ne 'closed')",
      );
    if (filters.length) query.filterby = filters.join(" and ");
    if (kind === "project") {
      const projects = await readList<Project>(await request("projects", query));
      return projects.map(({ id, name, projectKey, isBillableByDefault, updatedOn }) => ({
        kind,
        id,
        name,
        key: projectKey,
        projectId: id,
        isBillable: isBillableByDefault,
        updatedOn,
      }));
    }
    const tasks = await readList<Task>(await request("me/allavailabletasks", query));
    return tasks.map(({ id, name, taskIdentifier, projectId, project, typeOfWorkId, updatedOn }) => {
      const owner = projectId ?? project?.id;
      return {
        kind,
        id,
        name,
        key: taskIdentifier,
        projectId: owner,
        projectName: project?.name,
        isBillable: owner ? (project?.isBillableByDefault ?? undefined) : false,
        typeOfWorkId,
        updatedOn,
      };
    });
  }

  async function resolve(refs?: ActivityRef[]) {
    const items = (await Promise.all([load("project", refs), load("task", refs)])).flat();
    if (!refs) {
      const updated = (item: RecentItem) => Date.parse(item.updatedOn ?? "") || 0;
      return items.sort((a, b) => updated(b) - updated(a));
    }
    const byId = new Map(items.map((item) => [refKey(item), item]));
    return refs.flatMap((ref) => byId.get(refKey(ref)) ?? []);
  }

  if (options.activitySource === "updated") return (await resolve()).slice(0, limit);
  if (options.activitySource === "used") return (await resolve(await readHistory(userId))).slice(0, limit);

  const items: RecentItem[] = [];
  const seen = new Set<string>();
  const query = {
    filterby: `userId eq guid'${userId}'`,
    orderby: "startDateUtc desc, startTimeUtc desc, createdOn desc",
  };
  if (options.show === "projects") query.filterby += " and projectId ne null";
  if (options.show === "tasks") query.filterby += " and taskId ne null";
  // Stop after the latest 200 entries. Someone who books on fewer items than the limit
  // would otherwise page through their entire history on every refresh.
  let scanned = 0;
  for await (const entries of pages<Entry>(request, "timeentries", query, 40)) {
    const refs: ActivityRef[] = [];
    function add(kind: ActivityRef["kind"], id?: string) {
      if (!id) return;
      const ref = { kind, id };
      if (seen.has(refKey(ref))) return;
      seen.add(refKey(ref));
      refs.push(ref);
    }
    for (const entry of entries) {
      add("task", entry.taskId ?? entry.task?.id);
      add("project", entry.projectId ?? entry.project?.id ?? entry.task?.projectId);
    }
    items.push(...(await resolve(refs)));
    if (items.length >= limit || ++scanned >= 5) break;
  }
  return items.slice(0, limit);
}
