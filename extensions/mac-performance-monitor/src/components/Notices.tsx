/**
 * Every message shown instead of data: a read error, an app that is too old, an app
 * that isn't running. Full-screen versions for the commands, and empty-state info for widgets
 */

import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { ReactElement } from "react";
import { MINIMUM_APP_VERSION, RELEASES_URL } from "../data/appVersion";
import { MonitorStatus } from "../data/monitorStatus";
import { LiveStatsResult } from "../hooks/useLiveStats";
import { generateInactiveSvg } from "../utils/charts";
import { OpenMonitorAction, openApp } from "./Actions";

//! ------------------------------ Commands ------------------------------

interface ErrorNoticeProps {
  error: Error;
  onRetry: () => void;
}

/** Reading the data failed, so a read error is never mistaken for "not running" */
function ErrorNotice(props: ErrorNoticeProps) {
  const markdown = "## Could not read performance data\n\n```\n" + props.error.message + "\n```";

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={props.onRetry} />
          <OpenMonitorAction />
        </ActionPanel>
      }
    />
  );
}

interface UpdateNoticeProps {
  installedVersion: string;
}

/** The installed app is older than MINIMUM_APP_VERSION. Enter opens the releases page */
function UpdateNotice(props: UpdateNoticeProps) {
  const markdown =
    "## Update Mac Performance Monitor\n\n" +
    "Version " +
    props.installedVersion +
    " is installed. This extension needs version " +
    MINIMUM_APP_VERSION +
    " or later.";

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Releases Page" url={RELEASES_URL} />
          <OpenMonitorAction />
        </ActionPanel>
      }
    />
  );
}

/** The app isn't running, so there is nothing live to show. Enter opens it */
function InactiveNotice() {
  const svg = generateInactiveSvg("Mac Performance Monitor isn't running. Press Enter to open it.");

  return (
    <Detail
      markdown={"![Mac Performance Monitor](" + svg + "?raycast-width=760)"}
      actions={
        <ActionPanel>
          <OpenMonitorAction />
        </ActionPanel>
      }
    />
  );
}

/**
 * The notice a command shows instead of its data, or null when there is data to show.
 * Checked in this order: read error, app too old, app not running
 */
export function statusNotice(stats: LiveStatsResult): ReactElement | null {
  if (stats.error !== undefined) {
    return <ErrorNotice error={stats.error} onRetry={stats.refresh} />;
  }
  if (stats.outdatedVersion !== null) {
    return <UpdateNotice installedVersion={stats.outdatedVersion} />;
  }
  if (!stats.isAppRunning || stats.snapshot === null) {
    return <InactiveNotice />;
  }
  return null;
}

//! ------------------------------ Widgets ------------------------------

/** Empty-state content and actions shown inside a widget template instead of data */
export interface WidgetNotice {
  title: string;
  subtitle?: string;
  actions: ReactElement;
}

/**
 * The empty-state title, subtitle, and actions a widget shows instead of its data,
 * or null when there is data to show. `status` is undefined when the refresh failed
 * before reading it. Clicking the card opens the releases page or the app
 */
export function widgetNotice(status: MonitorStatus | undefined, error: Error | undefined): WidgetNotice | null {
  const openAppAction = (
    <ActionPanel>
      <Action title="Open Mac Performance Monitor" icon={Icon.AppWindow} onAction={openApp} />
    </ActionPanel>
  );

  if (error !== undefined || status === undefined) {
    return {
      title: "Could not read performance data",
      subtitle: error !== undefined && error.message ? error.message : undefined,
      actions: openAppAction,
    };
  }

  if (status.outdatedVersion !== null) {
    return {
      title: "Update Mac Performance Monitor",
      subtitle: "Version " + status.outdatedVersion + " is installed. Needs " + MINIMUM_APP_VERSION + " or later.",
      actions: (
        <ActionPanel>
          <Action.OpenInBrowser title="Open Releases Page" url={RELEASES_URL} />
        </ActionPanel>
      ),
    };
  }

  if (status.table === null) {
    return {
      title: "Mac Performance Monitor isn't running",
      subtitle: "Click to open it.",
      actions: openAppAction,
    };
  }
  return null;
}
