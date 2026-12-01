import { useEffect, useState } from "react";
import { getApplications } from "@raycast/api";
import { readWorkspace, type Project } from "../lib/orbit.ts";
import { detectConnection } from "../lib/installation.ts";
import { readProject, type ProjectDetails } from "../lib/projects.ts";

export async function connection() {
  let applications;
  try {
    applications = await getApplications();
  } catch {
    throw new Error(
      "Could not locate installed apps. Open Orbit, then refresh.",
    );
  }
  return detectConnection(applications);
}

export function useWorkspace() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setProjects([]);
    setLoading(true);
    setError(undefined);
    async function load() {
      try {
        await readWorkspace(
          await connection(),
          controller.signal,
          (projects) => {
            if (!controller.signal.aborted) setProjects([...projects]);
          },
        );
      } catch (error) {
        if (!controller.signal.aborted)
          setError(
            error instanceof Error
              ? error.message
              : "Could not load Orbit projects.",
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);
  return {
    projects,
    loading,
    error,
    refresh: () => setRevision((value) => value + 1),
  };
}

export function useProject(projectId: string) {
  const [details, setDetails] = useState<ProjectDetails>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setDetails(undefined);
    setError(undefined);
    setLoading(Boolean(projectId));
    async function load() {
      if (!projectId) return;
      try {
        const details = await readProject(
          await connection(),
          projectId,
          controller.signal,
        );
        if (!controller.signal.aborted) setDetails(details);
      } catch (error) {
        if (!controller.signal.aborted)
          setError(
            error instanceof Error
              ? error.message
              : "Could not read this project.",
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [projectId, revision]);
  return {
    details: details?.id === projectId ? details : undefined,
    loading,
    error,
    refresh: () => setRevision((value) => value + 1),
  };
}
