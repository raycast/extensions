import type * as Types from "@ui/types";
import * as CacheKey from "@ui/cache";
import * as LocalStorageKey from "@ui/localstorage";
import { ZabbixClient } from "@api/zabbix/main";
import { Cache, LocalStorage, showToast, Toast } from "@raycast/api";
import {
  ZabbixParamsTriggerGet,
  ZabbixResponseEventGet,
  ZabbixResponseEventGetResult,
  ZabbixResponseTriggerGet,
} from "../../api/zabbix/types";

const cache = new Cache();

/* Error reported by LoadProblems for a single request to a Zabbix Server */
export interface LoadProblemsError {
  /* Failed request: "data" for trigger.get, "event" for event.get */
  kind: "data" | "event";
  /* Zabbix Server Name */
  name: string;
  /* Error reason */
  reason: string;
}

interface LoadProblemsOptions {
  /* Skip event.get requests. Acknowledged messages and tags won't be loaded */
  skipEvents?: boolean;
  /* Cache Id where data is stored. Keeps lighter data (e.g. widget data without event details) separate from the command's full results */
  cacheId?: string;
  /* Called with cached data as soon as it's read from Cache, before fresh data arrives */
  onCachedData?: (data: Types.DataProblemsView[]) => void;
}

interface LoadProblemsResult {
  data: Types.DataProblemsView[];
  errors: LoadProblemsError[];
}

/**
 * Get the trigger.get params used by the Problems view and by the widgets.
 *
 * When params is given (custom problems) it's used with forced output and
 * selects. Otherwise the default params are used and min_severity is
 * overridden with the per-server LocalStorage value.
 *
 * @param server - Zabbix Server uuid or "all".
 * @param params - Custom Zabbix API POST Trigger, if any.
 */
export async function GetProblemsParams(
  server: string,
  params?: ZabbixParamsTriggerGet,
): Promise<ZabbixParamsTriggerGet> {
  /* Set Params */
  const output =
    params ??
    ({
      output: ["triggerid"],
      monitored: true,
      only_true: true,
      min_severity: 3,
      selectItems: ["itemid", "name_resolved", "lastvalue", "units"],
      selectLastEvent: ["name", "severity", "clock", "acknowledged"],
      selectHosts: ["name", "description"],
      sortfield: "lastchange",
      sortorder: "DESC",
    } as ZabbixParamsTriggerGet);
  if (params) {
    /* Override User Defined Params */
    output.output = ["triggerid"];
    output.selectItems = ["itemid", "name_resolved", "lastvalue", "units"];
    output.selectLastEvent = ["name", "severity", "clock", "acknowledged"];
    output.selectHosts = ["name", "description"];
  } else {
    /* Change min_severity */
    try {
      const minSeverity = await LocalStorage.getItem<number>(
        LocalStorageKey.KeyProblemsMinSeverity(server),
      );
      if (minSeverity) output.min_severity = minSeverity;
    } catch (error) {
      console.warn(error);
    }
  }

  return output;
}

/* Load Problems Data without toasts, so it can also run inside widgets
   (showToast throws during a widget run) */
export async function LoadProblems(
  ZabbixServer: Types.LocalStorageZabbixServer[],
  SelectedZabbixServer: string,
  Params: ZabbixParamsTriggerGet,
  options: LoadProblemsOptions = {},
): Promise<LoadProblemsResult> {
  /* Deep Clone Config */
  let config = structuredClone(ZabbixServer);

  /* Filter Config */
  if (SelectedZabbixServer.toLowerCase() !== "all")
    config = config.filter((v) => v.uuid === SelectedZabbixServer);

  let data: Types.DataProblemsView[] = [];
  const errors: LoadProblemsError[] = [];

  /* Promises */
  const promisesTriggerGet: Promise<ZabbixResponseTriggerGet>[] = [];

  /* Load Data */
  for (const item of config) {
    /* Get ZabbixClient and Fetch Data */
    const client = new ZabbixClient({ url: item.url, key: item.key });
    promisesTriggerGet.push(client.MethodTriggerGet(Params));

    /* Load Data from Cache */
    const cacheKey = CacheKey.Problems(item.uuid, Params, options.cacheId);
    if (cache.has(cacheKey)) {
      try {
        const d: Types.DataProblemsView[] = JSON.parse(cache.get(cacheKey)!);
        data.push(...d);
      } catch (error) {
        console.warn(error);
        cache.remove(cacheKey);
      }
    }
  }

  /* Set Cached Data */
  options.onCachedData?.(data);

  /* Wait for all trigger.get */
  const settledTriggers = await Promise.allSettled(promisesTriggerGet);

  /* Log trigger.get Errors */
  for (const [index, p] of settledTriggers.entries()) {
    if (p.status === "rejected") {
      const name = config.at(index)?.name;
      console.warn(`Zabbix Server "${name}"`, p.reason);
      errors.push({
        kind: "data",
        name: name ?? "",
        reason: p.reason instanceof Error ? p.reason.message : String(p.reason),
      });
    }
  }

  /* Load Event Data (parallel per server, non-mutating lookup) */
  const promisesEventGet = settledTriggers.map((p, index) => {
    if (p.status !== "fulfilled" || options.skipEvents) return undefined;
    const url = config.at(index)?.url;
    const key = config.at(index)?.key;
    const eventIds = p.value.result
      .map((v) => v.lastEvent?.eventid)
      .filter((v) => v !== undefined);
    if (!url || !key || !eventIds.length) return undefined;
    return LoadEvent(new ZabbixClient({ url: url, key: key }), eventIds);
  });
  const settledEvents = await Promise.allSettled(promisesEventGet);

  /* Map, Cache and Merge Data */
  let lastIndex = 0;
  for (const [index, p] of settledTriggers.entries()) {
    const name = config.at(index)?.name;
    const uuid = config.at(index)?.uuid;

    /* Skip Rejected Servers */
    if (p.status !== "fulfilled") continue;

    /* Log event.get Errors */
    const settledEvent = settledEvents.at(index);
    if (settledEvent?.status === "rejected") {
      console.warn(`Zabbix Server "${name}"`, settledEvent.reason);
      errors.push({
        kind: "event",
        name: name ?? "",
        reason:
          settledEvent.reason instanceof Error
            ? settledEvent.reason.message
            : String(settledEvent.reason),
      });
    }

    /* Remove Trigger with lowered severity */
    if (Params.min_severity)
      p.value.result = p.value.result.filter(
        (v) =>
          !v.lastEvent?.severity ||
          v.lastEvent.severity >= Params.min_severity!,
      );

    /* Get Event Data */
    const events =
      settledEvent?.status === "fulfilled" ? settledEvent.value : undefined;
    let eventsMap: Map<string, ZabbixResponseEventGetResult> | undefined =
      undefined;
    if (events) eventsMap = new Map(events.result.map((e) => [e.eventid, e]));

    /* Map to DataProblemsView */
    const d = p.value.result.map((v) => {
      let event;
      if (eventsMap && v.lastEvent?.eventid) {
        event = eventsMap.get(v.lastEvent.eventid);
      }

      return <Types.DataProblemsView>{
        server_uuid: uuid,
        server_name: name,
        event_get_result: event,
        ...v,
      };
    });

    /* Save on Cache */
    if (uuid)
      cache.set(
        CacheKey.Problems(uuid, Params, options.cacheId),
        JSON.stringify(d),
      );

    /* Replace Cached Data with Fresh Data */
    const startIndex = data.findIndex((v) => v.server_uuid === uuid);
    if (startIndex === -1) {
      data = data.toSpliced(lastIndex, 0, ...d);
    } else {
      const endIndex = data.findLastIndex((v) => v.server_uuid === uuid);
      const number = endIndex - startIndex + 1;
      data = data.toSpliced(startIndex, number, ...d);
    }
    lastIndex = data.findLastIndex((v) => v.server_uuid === uuid);
  }

  /* Order Data when fetching multiple zabbix server */
  if (config.length > 1)
    data.sort((a, b) => {
      const clockA = a.lastEvent?.clock;
      const clockB = b.lastEvent?.clock;
      if (!clockA || !clockB) return 0;
      if (clockA > clockB) return -1;
      if (clockA < clockB) return 1;
      return 0;
    });

  return { data, errors };
}

/* Load Event Data */
async function LoadEvent(
  client: ZabbixClient,
  ids: string[],
): Promise<ZabbixResponseEventGet> {
  return await client.MethodEventGet({
    eventids: ids,
    selectAcknowledges: "extend",
    selectTags: "extend",
  });
}

/**
 * Load Event Details only for the given problems and attach them.
 *
 * Requests acknowledges only (tags are never shown), grouped by Zabbix Server so each server gets one event.get.
 */
export async function AttachProblemEvents(
  Input: Types.DataProblemsView[],
  ZabbixServer: Types.LocalStorageZabbixServer[],
): Promise<LoadProblemsResult> {
  /* Exit on empty */
  if (!Input.length) return { data: Input, errors: [] };

  const errors: LoadProblemsError[] = [];

  /* Group Items by Server uuid */
  const groups = new Map<string, Types.DataProblemsView[]>();
  for (const item of Input) {
    const group = groups.get(item.server_uuid);
    if (group) group.push(item);
    else groups.set(item.server_uuid, [item]);
  }

  /* Event Data per Server uuid and eventid */
  const eventsByKey = new Map<
    string,
    Map<string, ZabbixResponseEventGetResult>
  >();

  /* Load Events (parallel per server) */
  await Promise.all(
    [...groups.entries()].map(async ([uuid, items]) => {
      /* Find Config */
      const config = ZabbixServer.find((v) => v.uuid === uuid);
      if (!config?.url || !config.key) return;

      /* Unique Event Ids */
      const eventIds: string[] = [];
      for (const item of items) {
        const id = item.lastEvent?.eventid;
        if (id && !eventIds.includes(id)) eventIds.push(id);
      }
      if (!eventIds.length) return;

      try {
        const events = await new ZabbixClient({
          url: config.url,
          key: config.key,
        }).MethodEventGet({
          eventids: eventIds,
          selectAcknowledges: "extend",
        });

        const byEventId = new Map<string, ZabbixResponseEventGetResult>();
        for (const e of events.result) byEventId.set(e.eventid, e);
        eventsByKey.set(uuid, byEventId);
      } catch (error) {
        console.warn(`Zabbix Server "${config.name}"`, error);
        errors.push({
          kind: "event",
          name: config.name,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }),
  );

  /* Attach Event Data */
  const data = Input.map((item) => {
    const eventid = item.lastEvent?.eventid;
    const event = eventid
      ? eventsByKey.get(item.server_uuid)?.get(eventid)
      : undefined;

    return <Types.DataProblemsView>{
      ...item,
      event_get_result: event ?? item.event_get_result,
    };
  });

  return { data, errors };
}

/* Load Problems Data for the Problems command. Shows toasts on errors */
export async function LoadData(
  ZabbixServer: Types.LocalStorageZabbixServer[],
  SelectedZabbixServer: string,
  Params: ZabbixParamsTriggerGet,
  SetData: React.Dispatch<
    React.SetStateAction<Types.DataProblemsView[] | undefined>
  >,
): Promise<void> {
  const { data, errors } = await LoadProblems(
    ZabbixServer,
    SelectedZabbixServer,
    Params,
    { onCachedData: SetData },
  );

  /* Set Merged Data */
  SetData(data);

  /* Toast Errors */
  for (const error of errors) {
    await showToast({
      style: Toast.Style.Failure,
      title:
        error.kind === "data"
          ? `Error Loading Zabbix Data from "${error.name}"`
          : `Error Loading Zabbix Event Data from "${error.name}"`,
      message: error.reason,
    });
  }
}
