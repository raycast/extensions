import { useEffect, useMemo, useState } from "react";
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
 * on frame 0 and refreshes asynchronously in the background without ever blocking the UI.
 */
export function useWorkspaceMetadata() {
  const [meta, setMeta] = useState<OpenTodoMetadataCache>(() => {
    const cached = readCachedMetadata();
    return (
      cached ?? {
        me: null,
        workspaces: [],
        projects: [],
        sections: [],
        labels: [],
        updatedAt: 0,
      }
    );
  });
  const [hasCache] = useState<boolean>(() => Boolean(readCachedMetadata()));
  const [isRefreshing, setIsRefreshing] = useState<boolean>(!hasCache);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    fetchWorkspaceMetadata()
      .then((fresh) => {
        if (!cancelled) {
          setMeta(fresh);
          setError(null);
          setIsRefreshing(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err);
          setIsRefreshing(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
    isRefreshing,
    error,
  };
}
