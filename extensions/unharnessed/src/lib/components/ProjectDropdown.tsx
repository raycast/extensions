import { Form } from "@raycast/api";
import { useProjects } from "@/lib/hooks";
import { displayPath } from "@/lib/platform";

type Props = Omit<Form.Dropdown.Props, "children" | "title" | "isLoading">;

export function ProjectDropdown(props: Props) {
  const { data: projects = [], isLoading } = useProjects();
  const roots = [...new Set(projects.map((project) => project.root))];
  return (
    <Form.Dropdown
      {...props}
      title="Project"
      isLoading={isLoading}
      info="Folders inside the Project Roots preference. Runs can only start there."
    >
      {roots.map((root) => (
        <Form.Dropdown.Section key={root} title={displayPath(root)}>
          {projects
            .filter((project) => project.root === root)
            .map((project) => (
              <Form.Dropdown.Item key={project.path} value={project.path} title={project.name} />
            ))}
        </Form.Dropdown.Section>
      ))}
    </Form.Dropdown>
  );
}
