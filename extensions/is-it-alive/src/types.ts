export type SiteProvider =
  | "statuspage"
  | "railway"
  | "incidentio"
  | "betterstack"
  | "instatus"
  | "checkly"
  | "rss"
  | "aws"
  | "heroku"
  | "salesforce"
  | "uptimecom"
  | "googlecloud"
  | "aistudio"
  | "outagedeck"
  | "onlineornot"
  | "firehydrant"
  | "rootly"
  | "datadog"
  | "apple"
  | "playstation"
  | "midjourney";

export type StatusIndicator = "none" | "minor" | "major" | "critical";

export type ComponentStatusValue =
  | "operational"
  | "degraded_performance"
  | "partial_outage"
  | "major_outage"
  | "under_maintenance";

export interface MonitoredSite {
  id: string;
  name: string;
  url: string;
  provider: SiteProvider;
  monitoredRegions?: string[];
  createdAt: string;
}

export interface FetchSnapshotInput {
  url: string;
  monitoredRegions?: string[];
}

export interface AdapterFetchInput extends FetchSnapshotInput {
  /**
   * False for the list view. Adapters skip the requests that only feed
   * components, day history, and uptime.
   */
  includeHistory: boolean;
}

export interface ComponentStatus {
  id: string;
  name: string;
  status: ComponentStatusValue | string;
  /** Set on region summary rows: the components the row stands for, worst first. */
  members?: Array<{ name: string; status: ComponentStatusValue | string }>;
  /** Status page group; the detail view lists each group as its own section. */
  group?: string;
  regions?: string[];
  uptimePercent?: number;
  historyDays?: DayStatus[];
}

export interface StatusIncident {
  id: string;
  name: string;
  status: string;
  impact: string;
  updatedAt: string;
  body?: string;
  /** Newest first. */
  updates?: Array<{ status: string; body: string; createdAt: string }>;
  affectedComponentIds?: string[];
  regions?: string[];
}

export interface DayStatus {
  date: string;
  level: "operational" | "degraded" | "partial" | "major" | "unknown";
}

export interface StatusSnapshot {
  pageName: string;
  pageUrl: string;
  overallDescription: string;
  indicator: StatusIndicator;
  components: ComponentStatus[];
  incidents: StatusIncident[];
  historyDays?: DayStatus[];
  uptimePercent?: number;
  fetchedAt: string;
  error?: string;
  /** Set when the saved provider failed and detection found a working one. */
  redetectedProvider?: SiteProvider;
  regionFilter?: {
    monitored: string[];
    hiddenIncidents: number;
    hiddenComponents: number;
  };
}

/** Adapters throw on failure; the registry turns errors into snapshots. */
export interface StatusAdapter {
  fetchSnapshot(input: AdapterFetchInput): Promise<StatusSnapshot>;
  /** Resolves true for this platform. False or a rejection means "not this one". */
  detect?(siteUrl: string): Promise<boolean>;
}
