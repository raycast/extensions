import { useRef, useState } from "react";
import { getApplications } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readWorkspace, type Project } from "../lib/orbit.ts";
import { detectConnection } from "../lib/installation.ts";
import { readProject } from "../lib/projects.ts";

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
  const abortable = useRef<AbortController | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const { isLoading, error, revalidate } = usePromise(
    async () => {
      const signal = abortable.current?.signal;
      return readWorkspace(await connection(), signal, (projects) => {
        if (!signal?.aborted) setProjects([...projects]);
      });
    },
    [],
    {
      abortable,
      onWillExecute: () => setProjects([]),
      failureToastOptions: { title: "Could Not Load Orbit Projects" },
    },
  );
  return {
    projects,
    loading: isLoading,
    error: error?.message,
    refresh: revalidate,
  };
}

export function useProject(projectId: string) {
  const abortable = useRef<AbortController | null>(null);
  const {
    data: details,
    isLoading,
    error,
    revalidate,
  } = usePromise(
    async (id: string) => {
      const signal = abortable.current?.signal;
      return readProject(await connection(), id, signal);
    },
    [projectId],
    {
      abortable,
      execute: Boolean(projectId),
      failureToastOptions: { title: "Could Not Read Project" },
    },
  );
  return {
    details: details?.id === projectId ? details : undefined,
    loading: isLoading,
    error: error?.message,
    refresh: revalidate,
  };
}
