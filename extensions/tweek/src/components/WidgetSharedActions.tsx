import {
  Action,
  ActionPanel,
  Icon,
  openCommandPreferences,
  openExtensionPreferences,
} from "@raycast/api";
import React from "react";
import { WidgetErrorState } from "../hooks/useWidgetData";
import { DashboardLaunchContext } from "../types";

export interface WidgetUtilityActionsProps {
  calendarId?: string;
  dashboardContext?: DashboardLaunchContext;
  dashboardTitle?: string;
  error?: WidgetErrorState | null;
  onRefresh: () => void;
  onOpenDashboard: (context?: DashboardLaunchContext) => void;
  onOpenCreateTask: () => void;
}

export function WidgetUtilityActionsSection({
  calendarId,
  dashboardContext,
  dashboardTitle = "Open Tweek Dashboard",
  onRefresh,
  onOpenDashboard,
  onOpenCreateTask,
}: Omit<WidgetUtilityActionsProps, "error">) {
  return (
    <ActionPanel.Section>
      <Action
        title={dashboardTitle}
        icon={Icon.AppWindowList}
        onAction={() =>
          onOpenDashboard(
            dashboardContext ?? (calendarId ? { calendarId } : undefined),
          )
        }
      />
      <Action
        title="Create New Task"
        icon={Icon.Plus}
        onAction={onOpenCreateTask}
      />
      <Action
        title="Refresh Widget"
        icon={Icon.RotateAntiClockwise}
        onAction={onRefresh}
      />
      <Action
        title="Configure Widget"
        icon={Icon.Gear}
        onAction={openCommandPreferences}
      />
      <Action
        title="Open Extension Preferences"
        icon={Icon.Key}
        onAction={openExtensionPreferences}
      />
    </ActionPanel.Section>
  );
}

export function WidgetCardActions({
  calendarId,
  dashboardContext,
  dashboardTitle = "Open Tweek Dashboard",
  error,
  onRefresh,
  onOpenDashboard,
  onOpenCreateTask,
}: WidgetUtilityActionsProps) {
  if (error?.isAuthError) {
    return (
      <ActionPanel>
        <Action
          title="Open Extension Preferences"
          icon={Icon.Key}
          onAction={openExtensionPreferences}
        />
        <Action
          title="Refresh Widget"
          icon={Icon.RotateAntiClockwise}
          onAction={onRefresh}
        />
      </ActionPanel>
    );
  }

  if (error?.isCalendarOverrideError) {
    return (
      <ActionPanel>
        <Action
          title="Configure Widget"
          icon={Icon.Gear}
          onAction={openCommandPreferences}
        />
        <Action
          title="Refresh Widget"
          icon={Icon.RotateAntiClockwise}
          onAction={onRefresh}
        />
        <Action
          title={dashboardTitle}
          icon={Icon.AppWindowList}
          onAction={() => onOpenDashboard(undefined)}
        />
      </ActionPanel>
    );
  }

  return (
    <ActionPanel>
      <WidgetUtilityActionsSection
        calendarId={calendarId}
        dashboardContext={dashboardContext}
        dashboardTitle={dashboardTitle}
        onRefresh={onRefresh}
        onOpenDashboard={onOpenDashboard}
        onOpenCreateTask={onOpenCreateTask}
      />
    </ActionPanel>
  );
}
