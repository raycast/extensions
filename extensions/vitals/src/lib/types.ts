// The shapes the vitals command answers with --json. The JSON is its contract: fields can be
// added, never renamed, so everything here that may be missing is optional.

export interface Measured {
  measured_at?: string;
  measured_seconds_ago?: number;
  note?: string;
}

export type Metric = "cpu" | "memory" | "power" | "disk" | "network";

export interface AppSummary {
  name: string;
  path?: string;
  is_macos?: boolean;
  processes_count?: number;
  memory_mb?: number;
  cpu_percent?: number;
  power_watts?: number;
  disk_mb_per_s?: number;
  network_mb_per_s?: number;
  ports?: number[];
  projects?: string[];
}

export interface TopApps extends Measured {
  apps: AppSummary[];
  apps_running?: number;
  by?: Metric;
}

export interface Status extends Measured {
  cpu?: { percent_of_all_cores?: number; chip?: string; cores?: number; load_average_1m?: number };
  memory?: { used_gb?: number; total_gb?: number; pressure?: string; swap_used_gb?: number; compressed_gb?: number };
  disk?: { free_gb?: number; total_gb?: number; read_mb_per_s?: number; write_mb_per_s?: number };
  network?: { download_mb_per_s?: number; upload_mb_per_s?: number };
  gpu?: { percent?: number };
  battery?: Battery;
  battery_life?: BatteryLife;
  temperatures?: { cpu_c?: number; gpu_c?: number; hottest_c?: number };
  fans?: { rpm?: number; maximum_rpm?: number }[];
  fan_control?: { mode?: string };
  power_watts?: number;
  uptime_hours?: number;
  neural_engine?: { active_percent?: number };
}

export interface Battery {
  percent?: number;
  charging?: boolean;
  plugged_in?: boolean;
  minutes_remaining?: number;
  health_percent?: number;
  cycles?: number;
}

export interface BatteryLife {
  drain_percent_per_awake_hour?: number;
  typical_hours_awake?: { from_100_to_20_percent?: number; from_80_to_20_percent?: number; from_100_to_empty?: number };
  last_charge?: { from_percent?: number; to_percent?: number; hours?: number; hours_awake?: number };
  note?: string;
}

export interface BatteryAnswer extends Measured {
  battery?: Battery;
  battery_life?: BatteryLife;
  power_watts?: number;
  apps?: AppSummary[];
}

export interface Notice {
  what: string;
  kind?: string;
  currently?: string;
  still_happening?: boolean;
  when_noticed?: string;
  times?: number;
}

export interface IdleServer {
  name: string;
  pid: number;
  path?: string;
  project?: string;
  ports?: number[];
  memory_mb?: number;
  running_hours?: number;
  idle_minutes?: number;
}

export interface Awake {
  app: string;
  held_minutes?: number;
  keeps_screen_on?: boolean;
  reasons?: string[];
}

export interface WhatsWrong extends Measured {
  summary?: string;
  noticed?: Notice[];
  idle_servers?: IdleServer[];
  keeping_mac_awake?: Awake[];
  memory_pressure?: string;
  running_hot?: boolean;
  heat_sources?: { app: string; share_percent?: number; cpu_percent?: number }[];
}

export interface Port {
  port: number;
  pid?: number;
  name?: string;
  app?: string;
  project?: string;
  reach?: "this_mac" | "linked" | "network" | string;
  section?: string;
  runs_as_root?: boolean;
  container?: string;
  image?: string;
  homebrew_service?: string;
  is_macos?: boolean;
}

export interface Ports extends Measured {
  ports: Port[];
  open_to_network?: number[];
  count?: number;
}

export interface Project {
  name: string;
  path: string;
  apps?: string[];
  ports?: number[];
  memory_mb?: number;
  cpu_percent?: number;
  processes?: { pid: number; name: string; memory_mb?: number; ports?: number[] }[];
}

export interface Projects extends Measured {
  projects: Project[];
  idle_servers?: IdleServer[];
}

export interface AgentSession {
  agent: string;
  name?: string;
  pid: number;
  project?: string;
  title?: string;
  status?: string;
  doing?: string;
  tool?: string;
  in?: string;
  running_hours?: number;
  cpu_percent_with_helpers?: number;
  memory_mb_with_helpers?: number;
  helpers?: number;
  ports?: number[];
  session_id?: string;
  started?: { kind?: string; name: string; pid: number; memory_mb?: number; quiet_minutes?: number; stuck?: boolean }[];
}

export interface Agents extends Measured {
  sessions: AgentSession[];
  count?: number;
}

export interface Limit {
  name: string;
  kind?: string;
  model?: string;
  used_percent?: number;
  left_percent?: number;
  resets_at?: string;
  resets_in_hours?: number;
  pace?: "on_pace" | "runs_out" | string;
  runs_out_in_hours?: number;
  spare_at_reset_percent?: number;
}

export interface Plan {
  tool: string;
  account?: string;
  plan?: string;
  limits: Limit[];
}

export interface Limits extends Measured {
  plans: Plan[];
  lead?: { tool: string; account?: string; limit: string; left_percent?: number; used_percent?: number };
  problems?: { tool: string; problem: string }[];
  shows?: "left" | "used" | string;
}

export interface Connection {
  interface: string;
  name?: string;
  ipv4: string[];
  ipv6: string[];
  mac_address?: string;
  primary?: boolean;
}

export interface Network extends Measured {
  connection?: string;
  ip_address?: string;
  ipv6_address?: string;
  mac_address?: string;
  router?: string;
  dns_servers?: string[];
  connections?: Connection[];
  public_ip_address?: string;
  public_ip_address_note?: string;
}

export interface BrewPackage {
  name: string;
  kind?: string;
  version?: string;
  new_version?: string;
  size_mb?: number;
  summary?: string;
  last_seen?: string;
}

export interface Homebrew extends Measured {
  packages: BrewPackage[];
  updates?: number;
  cleanup_would_free_mb?: number;
}

export interface HistoryPoint {
  start: string;
  minutes_measured?: number;
  cpu_average_percent?: number;
  cpu_peak_percent?: number;
  cpu_peak_celsius?: number;
  memory_average_gb?: number;
  power_average_watts?: number;
  gpu_peak_percent?: number;
  fans_peak_rpm?: number;
}

export interface History extends Measured {
  period?: string;
  from?: string;
  timeline?: HistoryPoint[];
  cpu?: { average_percent?: number; peak_percent?: number; peak_at?: string };
}
