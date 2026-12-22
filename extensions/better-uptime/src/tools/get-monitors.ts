import { fetchAllPages } from "../api";
import { endpoints } from "../constants";
import { MonitorItem } from "../interface";
import { describeMonitor } from "../tool-data";

/**
 * Get every monitor with its status, URL, type and when it was last checked.
 */
export default async function () {
  const monitors = await fetchAllPages<MonitorItem>(endpoints.monitors);

  return { monitors: monitors.map(describeMonitor) };
}
