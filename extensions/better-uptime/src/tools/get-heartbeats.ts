import { fetchAllPages } from "../api";
import { endpoints } from "../constants";
import { HeartbeatItem } from "../interface";
import { describeHeartbeat } from "../tool-data";

/**
 * Get every heartbeat with its status and how often it's expected.
 */
export default async function () {
  const heartbeats = await fetchAllPages<HeartbeatItem>(endpoints.heartbeats);

  return { heartbeats: heartbeats.map(describeHeartbeat) };
}
