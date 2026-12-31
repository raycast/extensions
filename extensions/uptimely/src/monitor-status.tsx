import {
  Cache,
  Color,
  Icon,
  LaunchType,
  MenuBarExtra,
  environment,
  launchCommand,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";

import { accountKey, dashboardUrl, getClient, statusIcon } from "./lib/raycast";
import { classifyStatus } from "./lib/uptime";
import { UptimelyApiError, describeError, type Monitor } from "./lib/uptimely-client";

type Snapshot = { monitors: Monitor[]; checkedAt: string; truncated: boolean };
type Blocked = { until: number; code: string };

const cache = new Cache();
const FRESH_MS = 5 * 60 * 1000;

function readJson<T>(key: string): T | undefined {
  const raw = cache.get(key);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

async function loadSnapshot(account: string): Promise<Snapshot> {
  // Keys are per project, so switching API keys never shows or blocks on another project's data.
  const SNAPSHOT_KEY = `snapshot:${account}`;
  const BLOCKED_KEY = `blocked:${account}`;
  // Opening the menu re-runs the command: reuse a recent snapshot instead of spending a request.
  const last = readJson<Snapshot>(SNAPSHOT_KEY);
  if (environment.launchType !== LaunchType.Background && last && Date.now() - Date.parse(last.checkedAt) < FRESH_MS) {
    return last;
  }
  // Once the monthly quota (or the burst limit) is hit, stop calling until it resets.
  const blocked = readJson<Blocked>(BLOCKED_KEY);
  if (blocked && Date.now() < blocked.until) {
    throw new UptimelyApiError(429, blocked.code, "Uptimely API calls are paused until the limit resets.", undefined);
  }
  try {
    const monitors = await getClient().listAllMonitors();
    // Spread to a plain array: the cached value is JSON, which would drop the `truncated` flag.
    const snapshot: Snapshot = {
      monitors: [...monitors],
      checkedAt: new Date().toISOString(),
      truncated: monitors.truncated,
    };
    cache.set(SNAPSHOT_KEY, JSON.stringify(snapshot));
    cache.remove(BLOCKED_KEY);
    return snapshot;
  } catch (error) {
    if (error instanceof UptimelyApiError && error.code === "quota_exhausted") {
      // The quota resets at the first instant of the next UTC month.
      const now = new Date();
      const until = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
      cache.set(BLOCKED_KEY, JSON.stringify({ until, code: error.code } satisfies Blocked));
    } else if (error instanceof UptimelyApiError && error.code === "rate_limited") {
      cache.set(BLOCKED_KEY, JSON.stringify({ until: Date.now() + 60_000, code: error.code } satisfies Blocked));
    }
    throw error;
  }
}

async function openCommand(name: string, title: string): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${title}` });
  }
}

function MonitorItem(props: { monitor: Monitor }) {
  return (
    <MenuBarExtra.Item
      icon={statusIcon(props.monitor.status)}
      title={props.monitor.name}
      subtitle={props.monitor.status.name}
      tooltip={props.monitor.active_monitoring_disabled ? "Probing is switched off" : undefined}
      onAction={() => open(dashboardUrl({ monitorId: props.monitor.id }))}
    />
  );
}

export default function MonitorStatus() {
  const { data, isLoading, error } = useCachedPromise(loadSnapshot, [accountKey()], { keepPreviousData: true });

  const monitors = data?.monitors ?? [];
  const down = monitors.filter((m) => classifyStatus(m.status) === "down");
  const degraded = monitors.filter((m) => classifyStatus(m.status) === "degraded");
  const up = monitors.filter((m) => classifyStatus(m.status) === "up");
  const unknown = monitors.filter((m) => classifyStatus(m.status) === "unknown");
  const partial = data?.truncated ? ` (first ${monitors.length} monitors only)` : "";

  const checkedDate = data ? new Date(data.checkedAt) : null;
  const checkedToday = checkedDate ? checkedDate.toDateString() === new Date().toDateString() : false;
  const stale = Boolean(error); // the last refresh failed; any cached data may be out of date
  const tooOld = checkedDate ? Date.now() - checkedDate.getTime() > 3 * 60 * 60 * 1000 : true; // 3 missed hourly refreshes

  let icon: { source: Icon; tintColor: Color };
  let title: string | undefined;
  let tooltip: string;
  if (error && (!data || tooOld)) {
    icon = { source: Icon.ExclamationMark, tintColor: Color.Orange };
    title = "?";
    tooltip = `Uptimely: ${describeError(error)}${checkedDate ? ` (last good check ${checkedDate.toLocaleString()})` : ""}`;
  } else if (down.length > 0) {
    icon = { source: Icon.XMarkCircle, tintColor: Color.Red };
    title = String(down.length);
    tooltip = `${down.length} Uptimely monitor${down.length === 1 ? "" : "s"} down`;
  } else if (degraded.length > 0) {
    icon = { source: Icon.Warning, tintColor: Color.Yellow };
    title = String(degraded.length);
    tooltip = `${degraded.length} Uptimely monitor${degraded.length === 1 ? "" : "s"} degraded`;
  } else if (unknown.length > 0) {
    icon = { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText };
    tooltip = `${unknown.length} Uptimely monitor${unknown.length === 1 ? "" : "s"} in maintenance or an unknown state`;
  } else {
    icon = { source: Icon.CheckCircle, tintColor: Color.Green };
    tooltip = data ? "All Uptimely monitors operational" : "Uptimely";
  }
  if (data) tooltip += partial;
  if (stale && !(error && (!data || tooOld))) {
    tooltip += " (stale)";
  }

  return (
    <MenuBarExtra icon={icon} title={title} tooltip={tooltip} isLoading={isLoading}>
      {error && (
        <MenuBarExtra.Section title="Last refresh failed">
          <MenuBarExtra.Item title={describeError(error)} />
          <MenuBarExtra.Item title="Open Extension Preferences…" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </MenuBarExtra.Section>
      )}
      {down.length > 0 && (
        <MenuBarExtra.Section title={`Down (${down.length})`}>
          {down.map((monitor) => (
            <MonitorItem key={monitor.id} monitor={monitor} />
          ))}
        </MenuBarExtra.Section>
      )}
      {degraded.length > 0 && (
        <MenuBarExtra.Section title={`Degraded (${degraded.length})`}>
          {degraded.map((monitor) => (
            <MonitorItem key={monitor.id} monitor={monitor} />
          ))}
        </MenuBarExtra.Section>
      )}
      {unknown.length > 0 && (
        <MenuBarExtra.Section title={`Maintenance or Unknown (${unknown.length})`}>
          {unknown.map((monitor) => (
            <MonitorItem key={monitor.id} monitor={monitor} />
          ))}
        </MenuBarExtra.Section>
      )}
      {data && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
            title={`${up.length} of ${monitors.length} operational${data.truncated ? " (partial list)" : ""}`}
            onAction={() => openCommand("search-monitors", "Search Monitors")}
          />
          <MenuBarExtra.Item
            title={`Checked ${
              checkedToday
                ? new Date(data.checkedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                : new Date(data.checkedAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })
            }`}
          />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Search Monitors"
          icon={Icon.MagnifyingGlass}
          onAction={() => openCommand("search-monitors", "Search Monitors")}
        />
        <MenuBarExtra.Item
          title="Recent Incidents"
          icon={Icon.List}
          onAction={() => openCommand("recent-incidents", "Recent Incidents")}
        />
        <MenuBarExtra.Item title="Open Uptimely" icon={Icon.Globe} onAction={() => open(dashboardUrl())} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
