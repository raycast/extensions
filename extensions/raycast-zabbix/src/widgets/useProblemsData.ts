import * as React from "react";
import { useLocalStorage } from "@raycast/utils";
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

/* Load Problems Data for widgets.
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

  /* useState: Data */
  const [Data, SetData] = React.useState<Types.DataProblemsView[]>();
  const [Errors, SetErrors] = React.useState<LoadProblemsError[]>();
  const [IsLoadingData, SetIsLoadingData] = React.useState<boolean>(true);

  /* useState: Reload counter bumped by actions */
  const [Reload, SetReload] = React.useState<number>(0);

  /* IsLoading LocalStorage */
  const IsLoadingLocalStorage = React.useMemo(() => {
    return IsLoadingZabbixServer || IsLoadingSelectedZabbixServer;
  }, [IsLoadingZabbixServer, IsLoadingSelectedZabbixServer]);

  /* Load Data when LocalStorage is ready or Reload changes */
  React.useEffect(() => {
    /* Wait for LocalStorage */
    if (IsLoadingLocalStorage) return;

    /* No Zabbix Server configured or selected */
    if (!ZabbixServer?.length || !SelectedZabbixServer) {
      SetData(undefined);
      SetErrors(undefined);
      SetIsLoadingData(false);
      return;
    }

    /* Cancel flag */
    let Cancelled = false;

    (async () => {
      /* Set Loading True */
      SetIsLoadingData(true);

      try {
        /* Set Params: same as the Problems command */
        const params = await GetProblemsParams(SelectedZabbixServer);
        /* The counter widget counts every severity */
        if (mode === "counter") delete params.min_severity;

        /* Load Data */
        const { data, errors } = await LoadProblems(
          ZabbixServer,
          SelectedZabbixServer,
          params,
          {
            /* Widgets never read event details */
            skipEvents: true,
            /* Keep widget data in its own cache, separate from the command's full results */
            cacheId: "problems-widget",
            onCachedData: (cached) => {
              if (!Cancelled) SetData(cached);
            },
          },
        );

        /* Exit when cancelled */
        if (Cancelled) return;

        /* Set Data */
        SetData(data);
        SetErrors(errors);
      } catch (error) {
        /* Keep isLoading false on errors too, like the widget docs require */
        if (Cancelled) return;
        console.warn(error);
        SetErrors([
          {
            kind: "data",
            name: SelectedZabbixServer,
            reason: error instanceof Error ? error.message : String(error),
          },
        ]);
      } finally {
        if (!Cancelled) SetIsLoadingData(false);
      }
    })();

    /* Cleanup */
    return () => {
      Cancelled = true;
    };
  }, [IsLoadingLocalStorage, ZabbixServer, SelectedZabbixServer, mode, Reload]);

  /* Callback: Reload Data */
  const ReloadData = React.useCallback(async (): Promise<void> => {
    SetReload((reload) => reload + 1);
  }, []);

  return {
    ZabbixServer,
    SelectedZabbixServer,
    Data,
    Errors,
    IsLoading: IsLoadingLocalStorage || IsLoadingData,
    ReloadData,
  };
}
