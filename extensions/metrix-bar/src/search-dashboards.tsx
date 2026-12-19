import { ActionPanel, Color, getPreferenceValues, Icon, List } from "@raycast/api";
import { useMemo, useState } from "react";

import { CommonActions, DashboardActions } from "./components/dashboard-actions";
import { DashboardDetailPane } from "./components/dashboard-detail-pane";
import { MetrixEmptyView } from "./components/settings-actions";
import { dashboardListIcon, useInlineIcons } from "./hooks/use-inline-icons";
import { useMetrixQuery } from "./hooks/use-metrix-query";
import { dashboardDisplayName } from "./lib/deeplinks";
import { type Dashboard, fetchAppInfo, fetchDashboardDetail, fetchDashboards, fetchGroups } from "./lib/metrix";
import { type DashboardFilter, dashboardKeywords, dashboardSubtitle, filterAndGroupDashboards } from "./lib/presenters";
import { resolveDetailState, resolveListStatus } from "./lib/view-state";

function dashboardAccessories(
  dashboard: Dashboard,
  isShowingDetail: boolean,
  isPinnedSection: boolean,
): List.Item.Accessory[] {
  if (isShowingDetail) return [];
  const accessories: List.Item.Accessory[] = [];
  if (!isPinnedSection && dashboard.pinned) {
    accessories.push({ icon: Icon.Pin, tooltip: "Pinned" });
  }
  if (!dashboard.enabled) {
    accessories.push({ tag: "Disabled", tooltip: dashboard.disabled_reason });
  } else if (dashboard.status === "error") {
    accessories.push({ tag: { value: "Error", color: Color.Red }, tooltip: "Dashboard reported an error" });
  }
  if (dashboard.update_available) {
    accessories.push({
      tag: {
        value: dashboard.update_incompatible ? "App Update" : "Update",
        color: dashboard.update_incompatible ? Color.Orange : Color.Blue,
      },
      tooltip: dashboard.update_incompatible ? "Update requires a newer Metrix.Bar version" : "Update available",
    });
  }
  return accessories;
}

export default function SearchDashboards() {
  const preferences = getPreferenceValues<Preferences>();
  const [filter, setFilter] = useState<DashboardFilter>("all");
  const [isShowingDetail, setIsShowingDetail] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const state = useMetrixQuery(fetchDashboards, preferences, []);
  const { data: dashboards = [], isLoading, revalidate } = state;

  const appInfoState = useMetrixQuery(fetchAppInfo, preferences, []);
  const groupsState = useMetrixQuery(fetchGroups, preferences, []);
  const detailQuery = useMetrixQuery(fetchDashboardDetail, preferences, [selectedId ?? ""], {
    execute: isShowingDetail && Boolean(selectedId),
  });

  const rawIcons = useMemo(() => dashboards.map((dashboard) => dashboard.icon), [dashboards]);
  const inlineIcons = useInlineIcons(rawIcons);

  const groupNames = useMemo(() => {
    const names = new Set<string>();
    for (const group of groupsState.data ?? []) {
      if (group.name.trim()) names.add(group.name.trim());
    }
    for (const dashboard of dashboards) {
      if (dashboard.group?.trim()) names.add(dashboard.group.trim());
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [dashboards, groupsState.data]);

  const hasUpdates = useMemo(() => dashboards.some((dashboard) => dashboard.update_available), [dashboards]);
  const sections = useMemo(() => filterAndGroupDashboards(dashboards, filter), [dashboards, filter]);

  const refreshAll = () => {
    void revalidate();
    void groupsState.revalidate();
    if (isShowingDetail && selectedId) {
      void detailQuery.revalidate();
    }
  };

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={isShowingDetail}
      onSelectionChange={setSelectedId}
      searchBarPlaceholder="Search dashboards by name, group, or ID…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Dashboards"
          value={filter}
          onChange={(value) => setFilter(value as DashboardFilter)}
        >
          <List.Dropdown.Item title="All Dashboards" value="all" />
          <List.Dropdown.Item title="Enabled" value="enabled" />
          <List.Dropdown.Item title="Disabled" value="disabled" />
          {hasUpdates && <List.Dropdown.Item title="Updates Available" value="updates" />}
          {groupNames.length > 0 && (
            <List.Dropdown.Section title="Groups">
              {groupNames.map((group) => (
                <List.Dropdown.Item key={group} title={group} value={`group:${group}`} />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      <MetrixEmptyView
        status={resolveListStatus(state, dashboards.length)}
        icon={Icon.AppWindowGrid3x3}
        actions={
          <ActionPanel>
            <CommonActions dashboards={dashboards} preferences={preferences} refresh={refreshAll} />
          </ActionPanel>
        }
      />
      {sections.map((section) => (
        <List.Section key={section.id} title={section.title}>
          {section.items.map((dashboard) => {
            const icon = dashboardListIcon(dashboard.icon, inlineIcons);
            const detailState = resolveDetailState(detailQuery, {
              active: isShowingDetail && selectedId === dashboard.id,
              matches: (detail) => detail.id === dashboard.id,
            });
            return (
              <List.Item
                key={dashboard.id}
                id={dashboard.id}
                title={dashboardDisplayName(dashboard)}
                subtitle={isShowingDetail ? undefined : dashboardSubtitle(dashboard)}
                icon={icon}
                keywords={dashboardKeywords(dashboard)}
                accessories={dashboardAccessories(dashboard, isShowingDetail, section.isPinnedSection)}
                detail={
                  isShowingDetail ? <DashboardDetailPane dashboard={dashboard} detailState={detailState} /> : undefined
                }
                actions={
                  <DashboardActions
                    dashboard={dashboard}
                    dashboards={dashboards}
                    groups={groupNames}
                    isPlus={Boolean(appInfoState.data?.plus)}
                    icon={icon}
                    preferences={preferences}
                    isShowingDetail={isShowingDetail}
                    onToggleDetail={() => setIsShowingDetail((showing) => !showing)}
                    refresh={refreshAll}
                  />
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
