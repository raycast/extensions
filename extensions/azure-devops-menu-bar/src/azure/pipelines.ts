import { activePipeline, pipelineActivityVersion, type PipelineData, type PipelineRow } from "../pipeline-state.ts";
import { buildPipelines } from "./builds.ts";
import { deployments } from "./environments.ts";
import { Azure, joinReads } from "./http.ts";
import type { Memberships } from "./identity.ts";
import { classicReleases } from "./releases.ts";

export async function pipelines(
  api: Azure,
  now: number,
  skipRelease: boolean,
  membership: Memberships,
): Promise<PipelineData> {
  const [{ rows, approvals, hasUnverifiedApprovals }, environments, classic] = await joinReads(
    buildPipelines(api, now, membership),
    deployments(api),
    classicReleases(api, now, skipRelease, membership),
  );
  if (environments) rows.push(...environments);
  rows.push(...classic.rows);
  const unique = [...new Map(rows.map((row) => [row.key, row])).values()];
  const approved = new Set(unique.filter((row) => row.approvedByMe).map((row) => row.runKey ?? row.key));
  for (const row of unique) {
    row.approvedByMe = activePipeline(row) && approved.has(row.runKey ?? row.key);
  }
  const newest = new Map<string, PipelineRow>();
  for (const row of unique) {
    if (!row.pipelineId || (row.kind !== "Run" && row.kind !== "Release Stage")) continue;
    const prior = newest.get(row.pipelineId);
    if (!prior || (Date.parse(row.date ?? "") || 0) > (Date.parse(prior.date ?? "") || 0)) {
      newest.set(row.pipelineId, row);
    }
  }
  for (const row of unique) {
    if (row.kind !== "Pipeline" || !row.pipelineId) continue;
    const latest = newest.get(row.pipelineId);
    if (latest) row.state = latest.state;
  }
  return {
    rows: unique.sort((a, b) => (Date.parse(b.date ?? "") || 0) - (Date.parse(a.date ?? "") || 0)),
    activityVersion: pipelineActivityVersion,
    release: classic.available ? "available" : "unavailable",
    environments: environments ? "available" : "unavailable",
    approvals: approvals ? "available" : "unavailable",
    notes: [
      ...(!classic.available
        ? ["Classic Releases unavailable. Optional Release (Read) and project access enable this view."]
        : []),
      ...(classic.notes ?? []),
      ...(!environments
        ? ["Environment deployment records are not exposed to this PAT or server. Open Environments in Azure DevOps."]
        : []),
      ...(!approvals
        ? ["The project YAML approvals API is not available to this PAT or server. Check runs in Azure DevOps."]
        : hasUnverifiedApprovals
          ? ["Some YAML approval checkpoints could not be verified. Check those runs in Azure DevOps."]
          : []),
    ],
  };
}
