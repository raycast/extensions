import { useCachedPromise } from "@raycast/utils";
import { useMemo } from "react";
import { getOpenTodoClient } from "../api/instance";
import type { Label, Project, Section, Workspace } from "../api/types";
import {
  OpenTodoMetadataCache,
  readCachedMetadata,
  scopePrefix,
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

export async function fetchWorkspaceMetadata(
  scope = scopePrefix(),
): Promise<OpenTodoMetadataCache> {
  const client = getOpenTodoClient(scope);
  const [me, workspaces, projects, sections, labels] = await Promise.all([
    client.getMe(),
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
  writeCachedMetadata(meta, scope);
  return meta;
}

/**
 * Loads lightweight workspace/project/section/label metadata synchronously from Raycast Cache
 * on frame 0 and refreshes asynchronously in the background via `useCachedPromise`.
 */
export function useWorkspaceMetadata() {
  const scope = scopePrefix();
  const initialData = useMemo(() => readCachedMetadata(scope), [scope]);
  const hasCache = Boolean(initialData);

  const { data, isLoading, error, revalidate } = useCachedPromise(
    fetchWorkspaceMetadata,
    [scope],
    {
      initialData,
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
    revalidate,
  };
}
