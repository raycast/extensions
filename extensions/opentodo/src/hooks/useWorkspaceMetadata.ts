import { useCachedPromise } from "@raycast/utils";
import { useMemo } from "react";
import { getOpenTodoClient } from "../api/instance";
import type {
  Label,
  MeResponse,
  Project,
  Section,
  Workspace,
} from "../api/types";
import {
  OpenTodoMetadataCache,
  readCachedMetadata,
  writeCachedMetadata,
} from "../lib/cache";
import { WorkspacePartitioner } from "../lib/workspaces";

const EMPTY_METADATA: OpenTodoMetadataCache = {
  me: null,
  workspaces: [],
  projects: [],
  sections: [],
  labels: [],
  updatedAt: 0,
};

export async function fetchWorkspaceMetadata(): Promise<OpenTodoMetadataCache> {
  const client = getOpenTodoClient();
  const [me, workspaces, projects, sections, labels] = await Promise.all([
    client.getMe().catch(() => null as MeResponse | null),
    client.listWorkspaces(),
    client.listProjects(),
    client.listSections(),
    client.listLabels(),
  ]);
  const meta: OpenTodoMetadataCache = {
    me,
    workspaces,
    projects,
    sections,
    labels,
    updatedAt: Date.now(),
  };
  writeCachedMetadata(meta);
  return meta;
}

/**
 * Loads lightweight workspace/project/section/label metadata synchronously from Raycast Cache
 * on frame 0 and refreshes asynchronously in the background via `useCachedPromise`.
 */
export function useWorkspaceMetadata() {
  const initialData = useMemo(() => readCachedMetadata(), []);
  const hasCache = Boolean(initialData);

  const { data, isLoading, error } = useCachedPromise(
    fetchWorkspaceMetadata,
    [],
    {
      initialData,
      keepPreviousData: true,
      failureToastOptions: { title: "Failed to load OpenTodo workspaces" },
    },
  );

  const meta = data ?? EMPTY_METADATA;

  const partitioner = useMemo(
    () => new WorkspacePartitioner(meta.workspaces, meta.projects, []),
    [meta.workspaces, meta.projects],
  );

  return {
    me: meta.me,
    workspaces: meta.workspaces as Workspace[],
    projects: meta.projects as Project[],
    sections: meta.sections as Section[],
    labels: meta.labels as Label[],
    partitioner,
    hasCache,
    isRefreshing: isLoading,
    error,
  };
}
