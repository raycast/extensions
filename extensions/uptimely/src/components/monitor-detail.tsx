import { Detail } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { getClient, showApiErrorToast, statusColor } from "../lib/raycast";
import { classifyStatus, computeUptimePercent, formatDuration, formatUptime, isHistoryTruncated } from "../lib/uptime";
import {
  describeError,
  mapWithConcurrency,
  type Incident,
  type Monitor,
  type StatusSegment,
} from "../lib/uptimely-client";
import MonitorActions from "./monitor-actions";

const HISTORY_DAYS = 30;
const INCIDENTS_TO_SCAN = 8;

type DetailData = {
  monitor: Monitor;
  segments: StatusSegment[];
  uptime: number | null;
  incidents: Incident[];
  /** True when the incident list could not be read (for example a key without incidents:read). */
  incidentsUnavailable: boolean;
};

async function loadDetail(monitorId: string): Promise<DetailData> {
  const client = getClient();
  // Incidents are optional here: a failure there must not hide the status history.
  const [monitor, history, recent] = await Promise.all([
    client.getMonitor(monitorId),
    client.getStatusHistory(monitorId, { days: HISTORY_DAYS, limit: 200 }),
    client.listIncidents({ limit: INCIDENTS_TO_SCAN }).catch(() => undefined),
  ]);
  // The incident list does not say which monitors an incident touched, so the
  // most recent few are opened and filtered to this monitor.
  const details = recent
    ? await mapWithConcurrency(recent.data, 3, (incident) => client.getIncident(incident.id).catch(() => undefined))
    : [];
  return {
    monitor,
    segments: history.data,
    uptime: isHistoryTruncated(history.data, 200, history.window_days)
      ? null
      : computeUptimePercent(history.data, history.window_days),
    incidents: details.filter(
      (incident): incident is Incident => !!incident && incident.monitors.some((m) => m.id === monitorId),
    ),
    incidentsUnavailable: !recent,
  };
}

function escapeCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function buildMarkdown(data: DetailData): string {
  const { monitor, segments, incidents } = data;
  const lines: string[] = [`# ${monitor.name}`];
  if (monitor.description) lines.push("", monitor.description);

  lines.push("", `## Status changes, last ${HISTORY_DAYS} days`);
  if (segments.length === 0) {
    lines.push("", "No status changes in this window.");
  } else {
    lines.push("", "| Status | Since | Lasted |", "| --- | --- | --- |");
    for (const segment of segments.slice(0, 15)) {
      const start = Date.parse(segment.starts_at);
      const end = segment.ends_at ? Date.parse(segment.ends_at) : Date.now();
      const kind = classifyStatus(segment.status);
      const marker = kind === "up" ? "🟢" : kind === "down" ? "🔴" : kind === "degraded" ? "🟡" : "⚪️";
      const lasted = segment.ends_at ? formatDuration(end - start) : `${formatDuration(end - start)} (now)`;
      const cause = segment.root_cause ? ` — ${escapeCell(segment.root_cause)}` : "";
      lines.push(
        `| ${marker} ${escapeCell(segment.status.name)}${cause} | ${new Date(start).toLocaleString()} | ${lasted} |`,
      );
    }
  }

  lines.push("", "## Recent incidents");
  if (data.incidentsUnavailable) {
    lines.push("", "Incidents could not be loaded. The API key may lack the incidents:read scope.");
  } else if (incidents.length === 0) {
    lines.push("", `None among the project's ${INCIDENTS_TO_SCAN} most recent incidents.`);
  } else {
    for (const incident of incidents) {
      const number = incident.number ? `#${incident.number} ` : "";
      const state = incident.state.is_resolved ? "Resolved" : incident.state.name;
      lines.push(`- **${number}${incident.title}** — ${state}, ${new Date(incident.created_at).toLocaleString()}`);
    }
  }
  return lines.join("\n");
}

export default function MonitorDetail(props: { monitor: Monitor; target?: string; uptime?: number | null }) {
  const { data, isLoading, error, revalidate } = useCachedPromise(loadDetail, [props.monitor.id], {
    onError: (error) => showApiErrorToast(error, "Could not load monitor"),
  });
  const monitor = data?.monitor ?? props.monitor;
  const uptime = data ? data.uptime : props.uptime;

  return (
    <Detail
      navigationTitle={monitor.name}
      isLoading={isLoading}
      markdown={
        data
          ? buildMarkdown(data)
          : error
            ? `# ${monitor.name}\n\nCould not load status history: ${describeError(error)}`
            : `# ${monitor.name}\n\nLoading status history…`
      }
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={monitor.status.name} color={statusColor(monitor.status)} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title={`Uptime (${HISTORY_DAYS} days)`} text={formatUptime(uptime)} />
          <Detail.Metadata.Label title="Type" text={monitor.monitor_type} />
          {props.target && <Detail.Metadata.Label title="Target" text={props.target} />}
          <Detail.Metadata.Label
            title="Probing"
            text={monitor.active_monitoring_disabled ? "Switched off" : "Active"}
          />
          <Detail.Metadata.Label title="Failure Threshold" text={`${monitor.failure_threshold} failed checks`} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Created" text={new Date(monitor.created_at).toLocaleString()} />
          <Detail.Metadata.Label title="Updated" text={new Date(monitor.updated_at).toLocaleString()} />
        </Detail.Metadata>
      }
      actions={
        <MonitorActions
          monitor={monitor}
          target={props.target}
          uptime={uptime}
          showDetailsAction={false}
          onRefresh={revalidate}
        />
      }
    />
  );
}
