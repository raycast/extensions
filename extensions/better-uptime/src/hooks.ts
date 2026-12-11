import { useCachedPromise } from "@raycast/utils";
import { fetchAllPages } from "./api";
import { endpoints } from "./constants";
import { HeartbeatGroupItem, HeartbeatItem, MonitorGroupItem, MonitorItem } from "./interface";

// Each list is cached, so it shows up right away the next time and refreshes in the background

export function useMonitors() {
  return useCachedPromise((path: string) => fetchAllPages<MonitorItem>(path), [endpoints.monitors], {
    keepPreviousData: true,
  });
}

export function useMonitorGroups() {
  return useCachedPromise((path: string) => fetchAllPages<MonitorGroupItem>(path), [endpoints.monitorGroups], {
    keepPreviousData: true,
  });
}

export function useHeartbeats() {
  return useCachedPromise((path: string) => fetchAllPages<HeartbeatItem>(path), [endpoints.heartbeats], {
    keepPreviousData: true,
  });
}

export function useHeartbeatGroups() {
  return useCachedPromise((path: string) => fetchAllPages<HeartbeatGroupItem>(path), [endpoints.heartbeatGroups], {
    keepPreviousData: true,
  });
}

export type MutateMonitors = ReturnType<typeof useMonitors>["mutate"];
export type MutateHeartbeats = ReturnType<typeof useHeartbeats>["mutate"];
