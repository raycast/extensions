import { List } from "@raycast/api";
import { useEffect } from "react";
import { useProjects } from "./environments";
import { ErrorView, showError } from "./errors";

/**
 * Projects for a form. Show the form once there is data, and keep it from then on: a refresh that
 * fails only shows a toast, because closing the form would lose what the person typed.
 */
export function useFormProjects() {
  const projects = useProjects();
  const refreshError = projects.data ? projects.error : undefined;
  useEffect(() => {
    if (refreshError) void showError(refreshError);
  }, [refreshError]);
  return projects;
}

/** Stands in for a form that has no projects yet, so nothing can be typed before they load. */
export function ProjectsPlaceholder(props: {
  title: string;
  projects: Pick<ReturnType<typeof useProjects>, "error" | "isLoading" | "revalidate">;
}) {
  const { error, isLoading, revalidate } = props.projects;
  return (
    <List isLoading={isLoading} searchBarPlaceholder={props.title}>
      {error && !isLoading && <ErrorView error={error} onRetry={revalidate} />}
    </List>
  );
}
