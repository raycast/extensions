import { ProjectsPlaceholder, useFormProjects } from "./components/projects-placeholder";
import { SecretForm } from "./components/secret-form";

export default function SaveSecret() {
  const projects = useFormProjects();
  if (!projects.data) return <ProjectsPlaceholder title="Save Secret" projects={projects} />;
  return <SecretForm projects={projects.data} isLoading={projects.isLoading} />;
}
