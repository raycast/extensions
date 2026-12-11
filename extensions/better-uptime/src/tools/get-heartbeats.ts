import { fetchAllPages } from "../api";
import { endpoints } from "../constants";
import { HeartbeatItem } from "../interface";

export default async function () {
  return { data: await fetchAllPages<HeartbeatItem>(endpoints.heartbeats) };
}
