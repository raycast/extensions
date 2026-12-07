import { existsSync, promises } from "fs";
import { ReactNode, useCallback, useEffect, useState } from "react";
import { validateAppIsInstalled } from "../actions";
import { NotInstalledError, NoWorkspacesError, UnknownError } from "../components";
import { SearchResult, Workspace, WorkspaceCache } from "../types/interfaces";
import { geNotInstalledMessage, getNoWorkspacesMessage } from "../utils/messageUtils";
import { getWorkspacesCachePath } from "../utils/pathUtils";

const getWorkspaces = async (profile?: string): Promise<Workspace[]> => {
  await validateAppIsInstalled();

  const workspaceCacheFilePath = getWorkspacesCachePath(profile);
  if (!existsSync(workspaceCacheFilePath)) {
    throw new Error(getNoWorkspacesMessage());
  }

  const fileBuffer = await promises.readFile(workspaceCacheFilePath, { encoding: "utf-8" });
  const cache = JSON.parse(fileBuffer) as WorkspaceCache;
  return cache.workspaces ?? [];
};

export function useWorkspaceSearch(): SearchResult<Workspace> {
  const [data, setData] = useState<Workspace[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [profile, setProfile] = useState<string>();
  const [errorView, setErrorView] = useState<ReactNode>();

  const revalidate = useCallback((profileId: string) => {
    setProfile(profileId);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getWorkspaces(profile)
      .then((workspaces) => {
        if (cancelled) return;
        setData(workspaces);
        setErrorView(undefined);
        setIsLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof Error && e.message === geNotInstalledMessage()) {
          setErrorView(<NotInstalledError />);
        } else if (e instanceof Error && e.message === getNoWorkspacesMessage()) {
          setErrorView(<NoWorkspacesError />);
        } else {
          console.error(e);
          setErrorView(<UnknownError />);
        }
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [profile]);

  return {
    data,
    isLoading,
    errorView,
    revalidate,
  };
}
