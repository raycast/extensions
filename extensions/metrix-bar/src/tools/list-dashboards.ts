import { getPreferenceValues } from "@raycast/api";
import { pick } from "es-toolkit";

import { fetchDashboards } from "../lib/metrix";

type Input = {
  /**
   * Optional filter for enabled state. Omit to list both enabled and disabled dashboards.
   */
  enabled?: boolean;
  /**
   * Optional custom sidebar group name to filter by (case-insensitive).
   */
  group?: string;
};

const SAFE_DASHBOARD_FIELDS = [
  "id",
  "dashboard_id",
  "name",
  "title",
  "enabled",
  "disabled_reason",
  "status",
  "pinned",
  "group",
  "category",
  "version",
  "update_available",
  "update_incompatible",
] as const;

/**
 * List installed local Metrix.Bar dashboard instances with safe metadata.
 */
export default async function tool(input: Input = {}) {
  const preferences = getPreferenceValues<Preferences>();
  const dashboards = await fetchDashboards(preferences);
  const targetGroup = input.group?.trim().toLowerCase();

  return dashboards
    .filter((dashboard) => {
      if (input.enabled !== undefined && dashboard.enabled !== input.enabled) return false;
      if (targetGroup && dashboard.group?.trim().toLowerCase() !== targetGroup) return false;
      return true;
    })
    .map((dashboard) => pick(dashboard, SAFE_DASHBOARD_FIELDS));
}
