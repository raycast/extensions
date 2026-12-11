import { getPreferenceValues, type Tool } from "@raycast/api";

import { actDashboardPanel, type PanelAction, refreshDashboard, setDashboardEnabled } from "../lib/metrix";

type DashboardControlAction = PanelAction | "refresh" | "enable" | "disable";

type Input = {
  /**
   * The exact installed dashboard instance ID returned by list-dashboards.
   */
  id: string;
  /**
   * The action to perform on the dashboard instance.
   */
  action: DashboardControlAction;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (input.action !== "enable" && input.action !== "disable") {
    return undefined;
  }
  return {
    message:
      input.action === "enable"
        ? `Enable Metrix.Bar dashboard "${input.id}"?`
        : `Disable Metrix.Bar dashboard "${input.id}"?`,
    info: [
      { name: "Dashboard ID", value: input.id },
      { name: "Action", value: input.action === "enable" ? "Enable" : "Disable" },
    ],
  };
};

/**
 * Control an installed Metrix.Bar dashboard's panel, refresh cycle, or enabled state.
 */
export default async function tool(input: Input) {
  const preferences = getPreferenceValues<Preferences>();
  if (input.action === "refresh") {
    await refreshDashboard(preferences, input.id);
    return { id: input.id, action: "refresh", queued: true };
  }
  if (input.action === "enable" || input.action === "disable") {
    const summary = await setDashboardEnabled(preferences, input.id, input.action === "enable");
    return {
      id: summary.id,
      name: summary.name,
      action: input.action,
      enabled: summary.enabled,
      status: summary.status,
    };
  }
  const panel = await actDashboardPanel(preferences, input.id, input.action);
  return {
    id: panel.id,
    action: input.action,
    open: panel.open,
    mode: panel.mode,
    full_screen: panel.full_screen,
  };
}
