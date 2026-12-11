import { useCachedPromise } from "@raycast/utils";
import { fetchAllPages } from "./api";
import { endpoints } from "./constants";
import { getTeamId } from "./team";
import { HeartbeatGroupItem, HeartbeatItem, MonitorGroupItem, MonitorItem } from "./interface";

// Each list is cached, so it shows up right away the next time and refreshes in the background.
// The team is part of what it's cached by and is passed to every request, so a list is always one team's.
// Previous data isn't kept when the team changes, for the same reason.

export function useMonitors() {
  return useCachedPromise(
    (path: string, teamId: string) => fetchAllPages<MonitorItem>(path, teamId),
    [endpoints.monitors, getTeamId()],
  );
}

export function useMonitorGroups() {
  return useCachedPromise(
    (path: string, teamId: string) => fetchAllPages<MonitorGroupItem>(path, teamId),
    [endpoints.monitorGroups, getTeamId()],
  );
}

export function useHeartbeats() {
  return useCachedPromise(
    (path: string, teamId: string) => fetchAllPages<HeartbeatItem>(path, teamId),
    [endpoints.heartbeats, getTeamId()],
  );
}

export function useHeartbeatGroups() {
  return useCachedPromise(
    (path: string, teamId: string) => fetchAllPages<HeartbeatGroupItem>(path, teamId),
    [endpoints.heartbeatGroups, getTeamId()],
  );
}

export type MutateMonitors = ReturnType<typeof useMonitors>["mutate"];
export type MutateHeartbeats = ReturnType<typeof useHeartbeats>["mutate"];
