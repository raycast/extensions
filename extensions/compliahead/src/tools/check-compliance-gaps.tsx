import {
  checkComplianceGaps,
  execCliJson,
  normalizeWorkspaceRoot,
} from "../lib/cli-runner";

export interface Input {
  /** Optional absolute path to target workspace directory. */
  workspaceRoot?: string;
}

/**
 * Evaluate workspace compliance gaps across ISO 42001, EU AI Act, GDPR, and NIST AI RMF.
 */
export default async function tool(input: Input = {}) {
  const workspaceRoot = normalizeWorkspaceRoot(input.workspaceRoot);
  if (!workspaceRoot) {
    return {
      ready: false,
      worm_status: "UNKNOWN",
      active_profile: "UNKNOWN",
      readiness_score_pct: null,
      blocking_reasons: [],
      remediations: [],
      error: "WORKSPACE_DIRECTORY_NOT_CONFIGURED",
    };
  }

  const [pubRes, statusRes] = await Promise.all([
    checkComplianceGaps(workspaceRoot),
    execCliJson(workspaceRoot, ["status"]),
  ]);
  const pubData = pubRes.data ?? {};
  const statusData = statusRes.data ?? {};

  return {
    ready: Boolean(pubRes.ready),
    worm_status: String(statusData.status || "UNKNOWN"),
    active_profile: String(statusData.profile || "UNKNOWN"),
    readiness_score_pct:
      typeof pubData.readiness_score_pct === "number"
        ? pubData.readiness_score_pct
        : null,
    blocking_reasons: Array.isArray(pubData.blocking_reasons)
      ? pubData.blocking_reasons
      : [],
    remediations: Array.isArray(pubData.remediations)
      ? pubData.remediations
      : [],
    error: pubRes.error || statusRes.error || null,
  };
}
