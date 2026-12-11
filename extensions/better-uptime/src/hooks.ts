import { useCachedPromise } from "@raycast/utils";
import { fetchAllPages } from "./api";
import { endpoints } from "./constants";
import { getTeamId } from "./team";
import { HeartbeatGroupItem, HeartbeatItem, MonitorGroupItem, MonitorItem } from "./interface";

// Each list is cached, so it shows up right away the next time and refreshes in the background.
// The team is part of what it's cached by, so switching team never shows another team's list.

type TeamArgs = [path: string, teamId: string];

export function useMonitors() {
  return useCachedPromise(
    (...[path]: TeamArgs) => fetchAllPages<MonitorItem>(path),
    [endpoints.monitors, getTeamId()],
    {
      keepPreviousData: true,
    },
  );
}

export function useMonitorGroups() {
  return useCachedPromise(
    (...[path]: TeamArgs) => fetchAllPages<MonitorGroupItem>(path),
    [endpoints.monitorGroups, getTeamId()],
    {
      keepPreviousData: true,
    },
  );
}

export function useHeartbeats() {
  return useCachedPromise(
    (...[path]: TeamArgs) => fetchAllPages<HeartbeatItem>(path),
    [endpoints.heartbeats, getTeamId()],
    {
      keepPreviousData: true,
    },
  );
}

export function useHeartbeatGroups() {
  return useCachedPromise(
    (...[path]: TeamArgs) => fetchAllPages<HeartbeatGroupItem>(path),
    [endpoints.heartbeatGroups, getTeamId()],
    {
      keepPreviousData: true,
    },
  );
}

export type MutateMonitors = ReturnType<typeof useMonitors>["mutate"];
export type MutateHeartbeats = ReturnType<typeof useHeartbeats>["mutate"];
