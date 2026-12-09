import { Action, ActionPanel, closeMainWindow, Icon, type Image, Keyboard, showToast, Toast } from "@raycast/api";

import { dashboardDisplayName, dashboardSettingsURL, dashboardURL } from "../lib/deeplinks";
import {
  actDashboardPanel,
  type ConnectionPreferences,
  type Dashboard,
  type PanelAction,
  patchDashboard,
  refreshAllEnabledDashboards,
  refreshDashboard,
  setDashboardEnabled,
} from "../lib/metrix";
import { CreateGroupForm, RenameDashboardForm } from "./dashboard-forms";
import { runMetrixAction, SettingsActions, showMetrixErrorToast } from "./settings-actions";

export function CommonActions({
  dashboards,
  preferences,
  refresh,
}: {
  dashboards: readonly Dashboard[];
  preferences: ConnectionPreferences;
  refresh: () => void;
}) {
  const enabledCount = dashboards.filter((dashboard) => dashboard.enabled).length;

  async function handleRefreshAll() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Refreshing All Dashboards…" });
    try {
      const result = await refreshAllEnabledDashboards(preferences);
      if (result.total === 0) {
        toast.style = Toast.Style.Success;
        toast.title = "No Enabled Dashboards";
        return;
      }
      toast.style = result.failed > 0 ? Toast.Style.Failure : Toast.Style.Success;
      toast.title =
        result.failed > 0
          ? `Refreshed ${result.refreshed} of ${result.total} Dashboards`
          : `Refreshed ${result.refreshed} ${result.refreshed === 1 ? "Dashboard" : "Dashboards"}`;
      refresh();
    } catch (error) {
      await showMetrixErrorToast("Could Not Refresh Dashboards", error);
    }
  }

  return (
    <ActionPanel.Section>
      <Action
        title="Refresh List"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
      {enabledCount > 0 && (
        <Action title="Refresh All Dashboards" icon={Icon.ArrowsContract} onAction={handleRefreshAll} />
      )}
      <SettingsActions />
    </ActionPanel.Section>
  );
}

export function DashboardActions({
  dashboard,
  dashboards,
  groups,
  isPlus,
  icon,
  preferences,
  isShowingDetail,
  onToggleDetail,
  refresh,
}: {
  dashboard: Dashboard;
  dashboards: readonly Dashboard[];
  groups: readonly string[];
  isPlus: boolean;
  icon: Image.ImageLike;
  preferences: ConnectionPreferences;
  isShowingDetail: boolean;
  onToggleDetail: () => void;
  refresh: () => void;
}) {
  const displayName = dashboardDisplayName(dashboard);
  const url = dashboardURL(dashboard);

  async function runPanelAction(action: PanelAction, label: string, shouldCloseLauncher: boolean) {
    try {
      const state = await actDashboardPanel(preferences, dashboard.id, action);
      if (shouldCloseLauncher && state.open) {
        await closeMainWindow();
      } else {
        await showToast({
          style: Toast.Style.Success,
          title: state.open ? `${label}: ${displayName}` : `Closed ${displayName}`,
        });
      }
    } catch (error) {
      await showMetrixErrorToast(`Could Not ${label}`, error);
    }
  }

  const handleRefreshDashboard = () =>
    runMetrixAction({
      run: () => refreshDashboard(preferences, dashboard.id),
      successTitle: "Dashboard Refresh Queued",
      successMessage: displayName,
      errorTitle: "Could Not Refresh Dashboard",
      onSuccess: refresh,
    });

  const handleToggleEnabled = () => {
    const nextEnabled = !dashboard.enabled;
    return runMetrixAction({
      run: async () => {
        await setDashboardEnabled(preferences, dashboard.id, nextEnabled);
      },
      successTitle: nextEnabled ? "Dashboard Enabled" : "Dashboard Disabled",
      successMessage: displayName,
      errorTitle: nextEnabled ? "Could Not Enable Dashboard" : "Could Not Disable Dashboard",
      onSuccess: refresh,
    });
  };

  const handleTogglePin = () => {
    const nextPinned = !dashboard.pinned;
    return runMetrixAction({
      run: async () => {
        await patchDashboard(preferences, dashboard.id, { pinned: nextPinned });
      },
      successTitle: nextPinned ? "Pinned to Sidebar" : "Unpinned from Sidebar",
      successMessage: displayName,
      errorTitle: "Could Not Update Pin State",
      onSuccess: refresh,
    });
  };

  const handleSetGroup = (group: string) =>
    runMetrixAction({
      run: async () => {
        await patchDashboard(preferences, dashboard.id, { group });
      },
      successTitle: group ? `Moved to ${group}` : "Cleared Custom Group",
      successMessage: displayName,
      errorTitle: "Could Not Update Group",
      onSuccess: refresh,
    });

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.Open
          title={dashboard.enabled ? "Open Panel" : "Open Dashboard Settings"}
          icon={dashboard.enabled ? icon : Icon.Gear}
          target={url}
        />
        {dashboard.enabled ? (
          <Action.Open title="Open Dashboard Settings" icon={Icon.Gear} target={dashboardSettingsURL(dashboard.id)} />
        ) : (
          <Action title="Enable Dashboard" icon={Icon.CheckCircle} onAction={handleToggleEnabled} />
        )}
        {dashboard.enabled && (
          <>
            <ActionPanel.Submenu title="Panel Actions" icon={Icon.AppWindow}>
              <Action
                title="Open in Window"
                icon={Icon.Window}
                onAction={() => runPanelAction("window", "Open in Window", true)}
              />
              <Action
                title="Toggle Panel"
                icon={Icon.Switch}
                onAction={() => runPanelAction("toggle", "Toggle Panel", true)}
              />
              <Action
                title="Close Panel"
                icon={Icon.XMarkCircle}
                onAction={() => runPanelAction("close", "Close Panel", false)}
              />
              <Action
                title="Open in Full Screen"
                icon={Icon.Maximize}
                onAction={() => runPanelAction("fullscreen", "Open in Full Screen", true)}
              />
              {isPlus && (
                <Action
                  title="Launch Standalone App"
                  icon={Icon.AppWindowSidebarLeft}
                  onAction={() => runPanelAction("app", "Launch Standalone App", true)}
                />
              )}
            </ActionPanel.Submenu>
            <Action
              title="Refresh Dashboard"
              icon={Icon.RotateClockwise}
              shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
              onAction={handleRefreshDashboard}
            />
          </>
        )}
        <Action
          title={isShowingDetail ? "Hide Details" : "Show Details"}
          icon={Icon.Sidebar}
          shortcut={{ modifiers: ["cmd"], key: "d" }}
          onAction={onToggleDetail}
        />
        {dashboard.enabled && (
          <>
            <Action.CreateQuicklink
              title="Add to Raycast Search"
              icon={icon}
              shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
              quicklink={{ name: displayName, link: url, icon: Icon.AppWindow }}
            />
            <Action.CopyToClipboard
              title="Copy Panel Link"
              icon={Icon.CopyClipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              content={url}
            />
          </>
        )}
        <Action
          title={dashboard.pinned ? "Unpin Dashboard" : "Pin Dashboard"}
          icon={Icon.Pin}
          shortcut={Keyboard.Shortcut.Common.Pin}
          onAction={handleTogglePin}
        />
        <ActionPanel.Submenu title="Manage Dashboard" icon={Icon.Pencil}>
          <Action.Push
            title="Rename Dashboard…"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={<RenameDashboardForm dashboard={dashboard} preferences={preferences} onSaved={refresh} />}
          />
          <ActionPanel.Submenu title="Move to Group" icon={Icon.Folder}>
            {groups.map((group) => (
              <Action
                key={group}
                title={group}
                icon={dashboard.group === group ? Icon.Check : Icon.Folder}
                onAction={() => handleSetGroup(group)}
              />
            ))}
            <Action.Push
              title="New Group…"
              icon={Icon.Plus}
              target={<CreateGroupForm dashboard={dashboard} preferences={preferences} onSaved={refresh} />}
            />
            {dashboard.group && (
              <Action title="Clear Group" icon={Icon.XMarkCircle} onAction={() => handleSetGroup("")} />
            )}
          </ActionPanel.Submenu>
          {dashboard.enabled && (
            <Action title="Disable Dashboard" icon={Icon.MinusCircle} onAction={handleToggleEnabled} />
          )}
        </ActionPanel.Submenu>
      </ActionPanel.Section>
      <CommonActions dashboards={dashboards} preferences={preferences} refresh={refresh} />
    </ActionPanel>
  );
}
