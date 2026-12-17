import { List } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { listProjects, Project } from "./api";

export function useProjects() {
  const { data: projects = [], isLoading, error } = useCachedPromise(listProjects, []);
  const [selectedId, setSelectedId] = useCachedState<string>("selected-project-id", "");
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
