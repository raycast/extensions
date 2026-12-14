/**
 * Top Apps widget: the apps using the most of the stat picked in the widget's
 * preferences right now. Refreshes on the "Live Refresh Cadence" while visible
 */

import { getPreferenceValues, Icon, Image, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { openCommandActions } from "../components/Actions";
import { widgetNotice } from "../components/Notices";
import { groupProcesses, topApps } from "../data/apps";
import { MonitorStatus, readMonitorStatus } from "../data/monitorStatus";
import { getActiveProcesses } from "../data/queries";
import { AppGroup, SortMetric } from "../data/types";
import { cadenceToMs, usePolling } from "../hooks/usePolling";
import { formatMetric } from "../utils/formatting";

/** A widget list shows at most 12 items */
const MAX_APPS = 12;

/** What one refresh reads: no apps when the app is too old or not running */
interface TopAppsData {
  status: MonitorStatus;
  apps: AppGroup[];
}

async function loadTopApps(metric: SortMetric): Promise<TopAppsData> {
  const status = await readMonitorStatus();
  if (status.table === null) {
    return { status: status, apps: [] };
  }
  const processes = await getActiveProcesses();
  const apps = topApps(groupProcesses(processes, status.table), metric, MAX_APPS);
  return { status: status, apps: apps };
}

/** The command each stat opens, with the icon its list rows use */
interface MetricInfo {
  command: string;
  commandTitle: string;
  icon: Icon;
}

function metricInfo(metric: SortMetric): MetricInfo {
  switch (metric) {
    case "memory":
      return { command: "memory", commandTitle: "Memory Stats", icon: Icon.MemoryChip };
    case "cpu":
      return { command: "cpu", commandTitle: "CPU Stats", icon: Icon.ComputerChip };
    case "gpu":
      return { command: "gpu", commandTitle: "GPU Stats", icon: Icon.Eye };
    case "disk":
      return { command: "disk", commandTitle: "Disk Stats", icon: Icon.HardDrive };
    case "energy":
      return { command: "energy", commandTitle: "Power & Thermals Stats", icon: Icon.Bolt };
  }
}

/** The app's own icon when it lives in a .app bundle, otherwise the stat's icon */
function appIcon(app: AppGroup, fallback: Icon): Image.ImageLike {
  if (app.executablePath !== null) {
    const end = app.executablePath.indexOf(".app/");
    if (end !== -1) {
      return { fileIcon: app.executablePath.substring(0, end + ".app".length) };
    }
  }
  return fallback;
}

export default function TopApps() {
  const prefs = getPreferenceValues<Preferences.Widgets.TopApps>();
  const metric = prefs.sortMetric;
  const info = metricInfo(metric);

  // The card shows a failed refresh itself (see widgetNotice), so no failure toast
  const loader = usePromise(loadTopApps, [metric], { onError: () => {} });
  usePolling(loader.revalidate, cadenceToMs(prefs.refreshCadence));

  const cardActions = openCommandActions(info.command, info.commandTitle);
  const hasResult = loader.data !== undefined || loader.error !== undefined;
  const notice = hasResult ? widgetNotice(loader.data?.status, loader.error) : null;
  const apps = notice === null && loader.data !== undefined ? loader.data.apps : [];

  const emptyTitle = notice !== null ? notice.title : "No app activity";
  const emptySubtitle = notice !== null ? notice.subtitle : "No app is using this right now.";
  const actions = notice !== null ? notice.actions : cardActions;

  return (
    <Widget.List layout={Widget.List.Layout.Rows} isLoading={loader.isLoading} actions={actions}>
      <Widget.EmptyState title={emptyTitle} subtitle={emptySubtitle} />
      {apps.map((app) => (
        <Widget.List.Item
          key={app.appName}
          id={app.appName}
          title={app.appName}
          icon={appIcon(app, info.icon)}
          accessories={[{ text: formatMetric(app, metric) }]}
          actions={cardActions}
        />
      ))}
    </Widget.List>
  );
}
