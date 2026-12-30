export type RailwayDayStatus =
  | "operational"
  | "degraded"
  | "partial"
  | "major"
  | "maintenance"
  | "none";

export type RailwayImpact =
  | "OPERATIONAL"
  | "DEGRADED_PERFORMANCE"
  | "PARTIAL_OUTAGE"
  | "MAJOR_OUTAGE";

export interface RailwayDay {
  date: string;
  status: RailwayDayStatus;
  incidents: Array<{ title: string; slug: string; durationMinutes: number }>;
}

export interface RailwayComponent {
  id: string;
  name: string;
  uptimePercentage?: string;
  months?: Array<{ days: RailwayDay[] }>;
}

export interface RailwayGroup {
  id: string;
  name: string;
  components: RailwayComponent[];
}

export interface RailwayStatusResponse {
  entries: Array<
    | { type: "component"; data: RailwayComponent }
    | { type: "group"; data: RailwayGroup }
  >;
  activeIncidents: Array<{
    id: string;
    title: string;
    status: string;
    createdAt: string;
    updates?: Array<{ status: string; message: string; createdAt: string }>;
    components?: Array<{
      id: string;
      name: string;
      groupName: string | null;
      impact: RailwayImpact;
    }>;
  }>;
  generatedAt: string;
}
