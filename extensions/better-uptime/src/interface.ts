export interface MonitorItem {
  id: string;
  type: string;
  attributes: MonitorItemAttributes;
}

export interface MonitorItemAttributes {
  // Playwright monitors have no URL
  url: string | null;
  pronounceable_name: string;
  monitor_type: string;
  last_checked_at: string | null;
  status: string;
  paused?: boolean;
  paused_at?: string | null;
  check_frequency: number;
  call: boolean;
  sms: boolean;
  email: boolean;
  push: boolean;
  monitor_group_id: string | number | null;
  http_method: string | null;
  regions: string[] | null;
  team_id?: string;
  team_name?: string;
  port?: string | null;
  required_keyword?: string | null;
  expected_status_codes?: number[] | null;
}

export interface MonitorsState {
  data: MonitorItem[];
}

export interface IncidentItem {
  id: string;
  type: string;
  attributes: IncidentItemAttributes;
}

// Who acknowledged or resolved an incident. The e-mail is missing when it wasn't a team member, like the API or Slack.
export interface IncidentActor {
  name: string;
  email: string | null;
}

export interface IncidentItemAttributes {
  name: string | null;
  url: string | null;
  http_method: string | null;
  cause: string | null;
  incident_group_id: string | number | null;
  // Missing while the incident is unconfirmed
  started_at: string | null;
  acknowledged_at: string | null;
  acknowledged_by: IncidentActor | null;
  resolved_at: string | null;
  resolved_by: IncidentActor | null;
  status: string;
  // Whether the incident belongs to another team that escalated it to this one
  shared?: boolean;
  team_id?: string;
  team_name: string;
  response_content: string | null;
  response_options: string | null;
  regions: string[] | null;
  response_url: string | null;
  screenshot_url: string | null;
  origin_url: string | null;
  escalation_policy_id: string | null;
  call: boolean;
  sms: boolean;
  email: boolean;
  push: boolean;
}

// What happened to an incident: comments, payloads from integrations, escalations, and state changes
export interface IncidentTimelineItem {
  id: string;
  attributes: {
    item_type: string;
    at: string;
    data?: {
      title?: string | null;
      // A comment's content is an object, and other items have text or something that isn't meant to be read
      content?: string | { text?: string; user?: { name?: string | null } | null } | null;
    } | null;
  };
}

export interface IncidentsState {
  data: IncidentItem[];
}

export interface IncidentsResponse {
  data: IncidentItem[];
  pagination: {
    prev: string | null;
    next: string | null;
  };
}

export interface HeartbeatItem {
  id: string;
  type: string;
  attributes: HeartbeatItemAttributes;
}

export interface HeartbeatItemAttributes {
  url: string;
  name: string;
  period: number;
  grace: number;
  call: boolean;
  sms: boolean;
  email: boolean;
  push: boolean;
  status: string;
  paused?: boolean;
  paused_at?: string | null;
  heartbeat_group_id: string | number | null;
  team_id?: string;
  team_name?: string;
}

export interface HeartbeatsState {
  data: HeartbeatItem[];
}

export interface MonitorGroupItem {
  id: string;
  type: string;
  attributes: MonitorGroupItemAttributes;
}

export interface MonitorGroupItemAttributes {
  name: string;
  sort_index: number | null;
  paused: boolean;
  created_at: string;
  updated_at: string;
}

export interface MonitorGroupsState {
  data: MonitorGroupItem[];
}

export interface HeartbeatGroupItem {
  id: string;
  type: string;
  attributes: HeartbeatGroupItemAttributes;
}

export interface HeartbeatGroupItemAttributes {
  name: string;
  sort_index: number | null;
  paused: boolean;
  created_at: string;
  updated_at: string;
}

export interface HeartbeatGroupsState {
  data: HeartbeatGroupItem[];
}

export type GroupItem = MonitorGroupItem | HeartbeatGroupItem;

export interface OnCallUser {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
  phone_numbers?: string[];
  // Whether the person is on holiday during part of the shift
  on_holiday?: boolean;
}

export interface OnCallShift {
  starts_at: string;
  ends_at: string;
  // Whether an override puts these people on call instead of the rotation
  override: boolean;
  users: OnCallUser[];
}

export interface OnCallScheduleItem {
  id: string;
  type: string;
  attributes: {
    // Missing only on a primary schedule without a name of its own
    name: string | null;
    default_schedule: boolean;
    // Without a time range, only the shift running now
    shifts?: OnCallShift[];
    team_id?: string;
    team_name?: string;
  };
}

export interface ResponseTimesResponse {
  data: {
    id: string;
    attributes: {
      regions: { region: string; response_times: { at: string; response_time: number }[] }[];
    };
  };
}
