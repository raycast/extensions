// Subset of the SolidPing API objects used by the extension.

export type CheckStatus = "created" | "up" | "down" | "validating" | "degraded" | "warning" | "stale" | string;

export interface Check {
  uid: string;
  name: string;
  slug: string;
  type: string;
  description?: string | null;
  config?: Record<string, unknown>;
  targetHost?: string | null;
  enabled: boolean;
  period: string;
  status: CheckStatus;
  statusChangedAt?: string | null;
  labels?: Record<string, string> | null;
  createdAt: string;
  lastResult?: {
    uid: string;
    status: string;
    timestamp: string;
    durationMs?: number;
  } | null;
}

export interface CheckResult {
  uid: string;
  checkUid: string;
  periodType: string;
  periodStart: string;
  status: string;
  durationMs?: number;
  region?: string;
  output?: Record<string, unknown> | null;
}

export interface Incident {
  uid: string;
  number?: number;
  checkUid?: string | null;
  checkSlug?: string | null;
  checkName?: string | null;
  kind: string;
  state: string;
  title?: string | null;
  startedAt: string;
  resolvedAt?: string | null;
  acknowledgedAt?: string | null;
  failureCount?: number;
  relapseCount?: number;
  check?: { slug: string; type: string; config?: Record<string, unknown> } | null;
  details?: { failure_reason?: string } | null;
}

export interface Me {
  user: { uid: string; email: string; name?: string };
  organization?: { slug: string; name: string } | null;
  organizations?: { slug: string; name: string; role: string }[];
}

export interface CreateCheckInput {
  name?: string;
  type: string;
  config: Record<string, unknown>;
  period: string;
  enabled?: boolean;
}
