import * as React from "react";
import { useCachedPromise, useLocalStorage } from "@raycast/utils";
import * as LocalStorageKey from "@ui/localstorage";
import {
  AttachProblemEvents,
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

/* Max items a card shows */
export const WidgetCardMaxItems = 12;

/* Fallback LocalStorage Key used by the Problems command when no server is selected */
const ShowAckKeyFallback = "05b41769-525a-42c1-a8d9-6c247a56cace";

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
  ShowAck?: boolean,
): Promise<ProblemsData | undefined> {
  /* No Zabbix Server configured or selected */
  if (!ZabbixServer?.length || !SelectedZabbixServer) return undefined;

  /* Set Params: same as the Problems command */
  const params = await GetProblemsParams(SelectedZabbixServer);
  /* The counter widget counts every severity */
  if (mode === "counter") delete params.min_severity;

  /* Load trigger data without events: the list filters and trims before it
     needs them, so events are fetched below for the visible problems only.
     Both modes keep their own cache namespace */
  const loaded = await LoadProblems(
    ZabbixServer,
    SelectedZabbixServer,
    params,
    {
      skipEvents: true,
      cacheId: "problems-widget",
    },
  );

  /* Counter keeps every problem and never reads event details */
  if (mode === "counter") return loaded;

  /* List card shows at most WidgetCardMaxItems tiles after the ack filter:
     skip events while loading triggers and fetch event details only for
     the problems that will appear on the card */
  const visible = (
    ShowAck === false
      ? loaded.data.filter((v) => v.lastEvent?.acknowledged === "0")
      : loaded.data
  ).slice(0, WidgetCardMaxItems);
  const events = await AttachProblemEvents(visible, ZabbixServer);

  return {
    data: events.data,
    errors: [...loaded.errors, ...events.errors],
  };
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

  /* useLocalStorage: Show Acknowledge Problems (same key as the Problems command) */
  const ShowAckKey = React.useMemo(() => {
    if (!SelectedZabbixServer) return ShowAckKeyFallback;
    return LocalStorageKey.KeyProblemsShowAck(SelectedZabbixServer);
  }, [SelectedZabbixServer]);
  const { value: ShowAck, isLoading: IsLoadingShowAck } =
    useLocalStorage<boolean>(ShowAckKey, true);

  /* IsLoading LocalStorage */
  const IsLoadingLocalStorage = React.useMemo(() => {
    return (
      IsLoadingZabbixServer || IsLoadingSelectedZabbixServer || IsLoadingShowAck
    );
  }, [IsLoadingZabbixServer, IsLoadingSelectedZabbixServer, IsLoadingShowAck]);

  /* useCachedPromise: Fetch Problems Data with server and mode as arguments */
  const {
    data: Problems,
    error: FetchError,
    isLoading: IsLoadingData,
    revalidate: RevalidateData,
  } = useCachedPromise(
    FetchProblemsData,
    [ZabbixServer, SelectedZabbixServer, mode, ShowAck],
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
