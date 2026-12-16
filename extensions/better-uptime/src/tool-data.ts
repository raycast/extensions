import { HeartbeatItem, IncidentItem, MonitorItem } from "./interface";
import { getDashboardUrl } from "./format";

// What the AI tools return. Only the fields that answer questions are sent, which keeps credentials, ping URLs and
// request details away from the AI, and keeps large accounts from filling its context.

export function describeMonitor(monitor: MonitorItem) {
  const { attributes } = monitor;

  return {
    id: monitor.id,
    name: attributes.pronounceable_name || attributes.url || `Monitor ${monitor.id}`,
    url: attributes.url,
    type: attributes.monitor_type,
    status: attributes.status,
    last_checked_at: attributes.last_checked_at,
    check_frequency_seconds: attributes.check_frequency,
    paused_at: attributes.paused_at ?? null,
    team_id: attributes.team_id,
    team_name: attributes.team_name,
    dashboard_url: getDashboardUrl("monitors", monitor.id, attributes.team_id),
  };
}

export function describeHeartbeat(heartbeat: HeartbeatItem) {
  const { attributes } = heartbeat;

  return {
    id: heartbeat.id,
    name: attributes.name,
    status: attributes.status,
    expected_every_seconds: attributes.period,
    grace_period_seconds: attributes.grace,
    paused_at: attributes.paused_at ?? null,
    team_id: attributes.team_id,
    team_name: attributes.team_name,
    dashboard_url: getDashboardUrl("heartbeats", heartbeat.id, attributes.team_id),
  };
}

export function describeIncident(incident: IncidentItem) {
  const { attributes } = incident;

  return {
    id: incident.id,
    name: attributes.name,
    cause: attributes.cause,
    status: attributes.status,
    url: attributes.url,
    started_at: attributes.started_at,
    acknowledged_at: attributes.acknowledged_at,
    acknowledged_by: attributes.acknowledged_by?.name ?? null,
    resolved_at: attributes.resolved_at,
    resolved_by: attributes.resolved_by?.name ?? null,
    team_id: attributes.team_id,
    team_name: attributes.team_name,
    dashboard_url: getDashboardUrl("incidents", incident.id, attributes.team_id),
  };
}
