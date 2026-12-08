import { existsSync, promises } from "fs";
import { usePromise } from "@raycast/utils";
import { validateAppIsInstalled } from "../actions";
import { NotInstalledError } from "../components";
import { SearchResult, Workspace, WorkspaceCache } from "../types/interfaces";
import { geNotInstalledMessage } from "../utils/messageUtils";
import { getWorkspacesCachePath } from "../utils/pathUtils";

async function fetchWorkspaces(profile: string): Promise<Workspace[]> {
  await validateAppIsInstalled();

  const workspaceCacheFilePath = getWorkspacesCachePath(profile);
  if (!existsSync(workspaceCacheFilePath)) {
    return [];
  }

  const fileBuffer = await promises.readFile(workspaceCacheFilePath, { encoding: "utf-8" });
  const cache = JSON.parse(fileBuffer) as WorkspaceCache;
  return cache.workspaces ?? [];
}

export function useWorkspaceSearch(profile: string): SearchResult<Workspace> {
  const { data, isLoading, error, revalidate } = usePromise(fetchWorkspaces, [profile]);
  const errorView = error?.message === geNotInstalledMessage() ? <NotInstalledError /> : undefined;

  return {
    data: data ?? [],
    isLoading,
    error: errorView ? undefined : error,
    errorView,
    revalidate,
  };
}
