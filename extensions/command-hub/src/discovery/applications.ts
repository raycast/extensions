import { getApplications } from "@raycast/api";
import type { DiscoveredApplication } from "../domain/catalog";
import { mapApplications, type ApplicationSource } from "./application-mapping";

export async function discoverApplications(): Promise<{
  applications: DiscoveredApplication[];
  warnings: string[];
}> {
  const applications = (await getApplications()) as ApplicationSource[];
  return mapApplications(applications);
}
