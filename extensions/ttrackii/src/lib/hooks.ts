import { showFailureToast, useLocalStorage, usePromise } from "@raycast/utils";
import { useCallback, useState } from "react";
import { session } from "./api";
import { workspaceStorageKey } from "./store";
import { selectedWorkspace } from "./domain";
import { message } from "./actions";
import { useAuth } from "../components/auth";

export function useWorkspaces() {
  const auth = useAuth();
  const [revision, setRevision] = useState(0);
  const {
    value,
    setValue,
    isLoading: readingWorkspace,
  } = useLocalStorage<string>(workspaceStorageKey());
  const { data, error, isLoading } = usePromise(
    (revision: number) => session(revision > 0),
    [revision],
    {
      onError: (error) => {
        auth.handle(error);
      },
    },
  );
  const workspaceId =
    !readingWorkspace && data && !error
      ? selectedWorkspace(data.workspaces, value)
      : "";
  const select = useCallback(
    (id: string) => {
      void setValue(id).catch((error) =>
        showFailureToast(error, { title: "Couldn't save workspace selection" }),
      );
    },
    [setValue],
  );
  const reload = useCallback(() => setRevision((revision) => revision + 1), []);
  return {
    data: error ? undefined : data,
    workspaceId,
    select,
    error: error ? message(error) : "",
    loading: isLoading || readingWorkspace,
    reload,
  };
}
