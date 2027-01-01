import { getPreferenceValues, List } from "@raycast/api";
import { createHash } from "node:crypto";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { listProjects, Project } from "./api";

export function useProjects() {
  const connection = connectionKey();
  const {
    data: projects = [],
    isLoading,
    error,
  } = useCachedPromise(listProjectsFor, [connection], { keepPreviousData: false });
  const [selectedId, setSelectedId] = useCachedState<string>(`selected-project-id:${connection}`, "");
  const project = projects.find((item) => item.id === selectedId) ?? projects[0];
  return { projects, project, isLoading, error, setSelectedId };
}

export function projectLabel(project: Project): string {
  return project.domain ? `${project.name} (${project.domain})` : project.name;
}

export function ProjectDropdown(props: {
  projects: Project[];
  project: Project | undefined;
  onChange: (id: string) => void;
}) {
  return (
    <List.Dropdown tooltip="Project" value={props.project?.id ?? ""} onChange={props.onChange} storeValue={false}>
      {props.projects.map((item) => (
        <List.Dropdown.Item key={item.id} value={item.id} title={projectLabel(item)} />
      ))}
    </List.Dropdown>
  );
}

// A hash of the API key and server, so cached projects and the chosen project
// never carry over to another account. The key itself is never stored.
function connectionKey(): string {
  const { apiKey, baseUrl } = getPreferenceValues<Preferences>();
  return createHash("sha256")
    .update(`${baseUrl ?? ""}|${apiKey}`)
    .digest("hex")
    .slice(0, 16);
}

// The connection is only the cache key: each account gets its own cached list.
async function listProjectsFor(connection: string): Promise<Project[]> {
  void connection;
  return listProjects();
}
