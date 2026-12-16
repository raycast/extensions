import * as React from "react";
import { useCachedPromise, useLocalStorage } from "@raycast/utils";
import {
  GetProblemsParams,
  LoadProblems,
  LoadProblemsError,
} from "@ui/ProblemsView/function";
import { LocalStorageKeyZabbixServer } from "@ui/localstorage";
import type * as Types from "@ui/types";

/* Data a widget needs:
   - "list": same params and filters used by the Problems command
   - "counter": every current problem, event.get not needed */
type ProblemsDataMode = "list" | "counter";

/* Problems Data returned by FetchProblemsData */
interface ProblemsData {
  data?: Types.DataProblemsView[];
  errors?: LoadProblemsError[];
}

/* Fetch Problems Data for widgets.
   Mirrors the Problems command: same LocalStorage keys, params and filters. */
async function FetchProblemsData(
  ZabbixServer: Types.LocalStorageZabbixServer[] | undefined,
  SelectedZabbixServer: string | undefined,
  mode: ProblemsDataMode,
): Promise<ProblemsData | undefined> {
  /* No Zabbix Server configured or selected */
  if (!ZabbixServer?.length || !SelectedZabbixServer) return undefined;

  /* Set Params: same as the Problems command */
  const params = await GetProblemsParams(SelectedZabbixServer);
  /* The counter widget counts every severity */
  if (mode === "counter") delete params.min_severity;

  /* Load Data. The counter doesn't read event details; the list shows message
     hints, so it loads them too. Both keep their own cache namespace */
  return await LoadProblems(ZabbixServer, SelectedZabbixServer, params, {
    skipEvents: mode === "counter",
    cacheId: "problems-widget",
  });
}

/* Load Problems Data for widgets through useCachedPromise.
   Mirrors the Problems command: same LocalStorage keys, params and filters. */
export function useProblemsData(mode: ProblemsDataMode) {
  /* useLocalStorage: Zabbix Server Config */
  const { value: ZabbixServer, isLoading: IsLoadingZabbixServer } =
    useLocalStorage<Types.LocalStorageZabbixServer[]>(
      LocalStorageKeyZabbixServer,
    );

  /* useLocalStorage: Selected Server */
  const {
    value: SelectedZabbixServer,
    isLoading: IsLoadingSelectedZabbixServer,
  } = useLocalStorage<string>("problems_selected_server");

  /* IsLoading LocalStorage */
  const IsLoadingLocalStorage = React.useMemo(() => {
    return IsLoadingZabbixServer || IsLoadingSelectedZabbixServer;
  }, [IsLoadingZabbixServer, IsLoadingSelectedZabbixServer]);

  /* useCachedPromise: Fetch Problems Data with server and mode as arguments */
  const {
    data: Problems,
    error: FetchError,
    isLoading: IsLoadingData,
    revalidate: RevalidateData,
  } = useCachedPromise(
    FetchProblemsData,
    [ZabbixServer, SelectedZabbixServer, mode],
    {
      /* Wait for LocalStorage before fetching */
      execute: !IsLoadingLocalStorage,
      /* Avoid flicker when the selected server changes */
      keepPreviousData: true,
      /* Widgets show errors in the card, no toast */
      onError: (error) => {
        console.warn(error);
      },
    },
  );

  /* Errors: fetch errors too, to keep them visible in the card */
  const Errors = React.useMemo(() => {
    if (Problems?.errors?.length) return Problems.errors;
    if (FetchError) {
      const error: LoadProblemsError = {
        kind: "data",
        name: SelectedZabbixServer ?? "",
        reason: FetchError.message,
      };
      return [error];
    }
    return Problems?.errors;
  }, [Problems, FetchError, SelectedZabbixServer]);

  return {
    ZabbixServer,
    SelectedZabbixServer,
    Data: Problems?.data,
    Errors,
    IsLoading: IsLoadingLocalStorage || IsLoadingData,
    ReloadData: RevalidateData,
  };
}
