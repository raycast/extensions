import { z } from "zod";
import { activePipeline, classify, stateEvent, type PipelineRow } from "../pipeline-state.ts";
import { Azure, chunks, joinReads, mapBounded, optionalRead } from "./http.ts";
import { approvalViewer, isIdentity, ref, type Memberships } from "./identity.ts";

const lower = (value?: string) => value?.toLowerCase() ?? "";
const id = z.number().int().positive();
const named = z.object({ id, name: z.string() });
const entry = z.object({ id, name: z.string().optional() });
const classicApproval = z.object({
  id,
  status: z.string(),
  createdOn: z.string().optional(),
  approver: ref.nullish(),
  approvedBy: ref.nullish(),
  approvalType: z.string().nullish(),
  attempt: z.number().int().nullish(),
  release: entry,
  releaseDefinition: entry.optional(),
  releaseEnvironment: entry.optional(),
});
const stage = named.extend({
  status: z.string(),
  modifiedOn: z.string().optional(),
  deploySteps: z
    .array(z.object({ attempt: z.number().int().optional(), operationStatus: z.string().optional() }))
    .optional(),
});
const release = named.extend({
  status: z.string(),
  releaseDefinition: named,
  createdOn: z.string().optional(),
  createdBy: ref.optional(),
  environments: z.array(stage).optional(),
  artifacts: z
    .array(
      z.object({ definitionReference: z.record(z.string(), z.object({ name: z.string().optional() })).optional() }),
    )
    .optional(),
});
const manual = z.object({
  id,
  status: z.string(),
  name: z.string().optional(),
  createdOn: z.string().optional(),
  releaseEnvironment: entry.nullish(),
});
const releaseOptions = { project: true, paging: "token", route: "release" } as const;

function approvalAttempt(item: z.infer<typeof classicApproval>) {
  if (item.releaseEnvironment && item.approvalType && item.attempt != null) {
    return `${item.release.id}:${item.releaseEnvironment.id}:${lower(item.approvalType)}:${item.attempt}`;
  }
  return undefined;
}

function latestDeployStep(environment: z.infer<typeof stage>) {
  return [...(environment.deploySteps ?? [])].sort((a, b) => (b.attempt ?? 0) - (a.attempt ?? 0))[0];
}

const classicStageKey = (releaseId: number, stageId: number, attempt = 1) =>
  `release:${releaseId}:stage:${stageId}:${attempt}`;

export async function classicReleases(api: Azure, now: number, skipProbe: boolean, membership: Memberships) {
  const rows: PipelineRow[] = [];
  if (skipProbe) return { available: false, rows };
  const root = api.config.projectRoot;
  const definitions = await optionalRead(() => api.list("release", "release/definitions", named, releaseOptions));
  if (!definitions) return { available: false, rows };
  for (const definition of definitions) {
    rows.push({
      key: `classic-definition:${definition.id}`,
      pipelineId: `release:${definition.id}`,
      pipeline: definition.name,
      title: definition.name,
      kind: "Pipeline",
      state: "Not Run",
      url: `${root}/_release?_a=releases&definitionId=${definition.id}`,
    });
  }
  const list = (query: Record<string, string | number>) =>
    api.list("release", "release/releases", release, {
      ...releaseOptions,
      query: { $expand: "environments,artifacts", ...query },
    });
  const viewer = approvalViewer(membership);
  const listApprovals = (statusFilter: "pending" | "approved", releaseIds?: number[]) =>
    api.list("release", "release/approvals", classicApproval, {
      ...releaseOptions,
      topKey: "top",
      query: { statusFilter, includeMyGroupApprovals: "false", releaseIdsFilter: releaseIds?.join(",") },
    });
  const loadReleases = async () => {
    const [recent, active] = await joinReads(
      optionalRead(() => list({ minCreatedTime: new Date(now - 30 * 86_400_000).toISOString() })),
      // EnvironmentStatus flags: InProgress, Queued, Scheduled.
      optionalRead(() => list({ environmentStatusFilter: 2 | 32 | 64 })),
    );
    if (!recent || !active) return undefined;
    const releases = new Map([...recent, ...active].map((item) => [item.id, item]));
    const activeIds = new Set([
      ...active.map((item) => item.id),
      ...recent
        .filter((item) =>
          item.environments?.some((stage) => ["inprogress", "queued", "scheduled"].includes(lower(stage.status))),
        )
        .map((r) => r.id),
    ]);
    const interventions = await mapBounded([...activeIds], async (releaseId) => ({
      releaseId,
      items: await api.list("release", `release/releases/${releaseId}/manualinterventions`, manual, releaseOptions),
    }));
    return { releases, interventions, activeIds };
  };
  const [releaseData, approvalData] = await joinReads(
    optionalRead(loadReleases),
    optionalRead(() => listApprovals("pending")),
  );
  if (!releaseData) return { available: false, rows: [] };
  const { releases, interventions, activeIds } = releaseData;
  const pending = approvalData?.filter((item) => lower(item.status) === "pending") ?? [];
  const missing = [...new Set(pending.map((item) => item.release.id))].filter((id) => !releases.has(id));
  const details = await mapBounded(missing, (id) =>
    optionalRead(
      async () =>
        (await api.get("release", `release/releases/${id}`, release, { project: true, route: "release" })).data,
    ),
  );
  for (const item of details) if (item) releases.set(item.id, item);
  const releaseIds = [...new Set([...activeIds, ...pending.filter(approvalAttempt).map((item) => item.release.id)])];
  const approved =
    approvalData &&
    (await optionalRead(async () =>
      (await mapBounded(chunks(releaseIds, 50), (batch) => listApprovals("approved", batch)))
        .flat()
        .filter((item) => lower(item.status) === "approved" && isIdentity(item.approvedBy, viewer.personal)),
    ));
  const approvedAttempts = new Set(approved?.map(approvalAttempt).filter((attempt) => attempt !== undefined));
  const waitingApprovedAttempts = new Set(
    pending.map(approvalAttempt).filter((attempt) => attempt !== undefined && approvedAttempts.has(attempt)),
  );
  const releaseRow = (item: z.infer<typeof release>): PipelineRow => ({
    key: `release:${item.id}`,
    runKey: `release:${item.id}`,
    pipelineId: `release:${item.releaseDefinition.id}`,
    pipeline: item.releaseDefinition.name,
    title: item.name,
    kind: "Classic Release",
    // "active" is a release lifecycle status, not a deployment result.
    state: lower(item.status) === "abandoned" ? "Canceled" : "Unknown",
    date: item.createdOn,
    branch: item.artifacts?.map((artifact) => artifact.definitionReference?.branch?.name).find(Boolean),
    user: item.createdBy?.displayName,
    url: `${root}/_releaseProgress?_a=release-pipeline-progress&releaseId=${item.id}`,
  });
  for (const item of releases.values()) {
    const row = releaseRow(item);
    rows.push(row);
    for (const stage of item.environments ?? []) {
      const step = latestDeployStep(stage);
      const state =
        lower(step?.operationStatus) === "cancelling"
          ? "Cancellation Requested"
          : lower(stage.status) === "notstarted"
            ? "Not Run"
            : classify(stage.status);
      const key = classicStageKey(item.id, stage.id, step?.attempt);
      rows.push({
        ...row,
        key,
        runKey: key,
        approvedByMe:
          ["Running", "Queued", "Cancellation Requested"].includes(state) &&
          pending.some((approval) => {
            const attempt = approvalAttempt(approval);
            return (
              approval.release.id === item.id &&
              approval.releaseEnvironment?.id === stage.id &&
              approval.attempt === (step?.attempt ?? 1) &&
              attempt !== undefined &&
              waitingApprovedAttempts.has(attempt)
            );
          }),
        title: `${row.title} / ${stage.name}`,
        kind: "Release Stage",
        state,
        result: stage.status,
        date: stage.modifiedOn ?? row.date,
        finishedAt: stage.modifiedOn,
        event: stateEvent(state),
      });
    }
  }
  for (const { releaseId, items } of interventions) {
    const item = releases.get(releaseId);
    if (!item) continue;
    const row = releaseRow(item);
    for (const intervention of items) {
      if (lower(intervention.status) !== "pending") continue;
      const stage = item.environments?.find((stage) => stage.id === intervention.releaseEnvironment?.id);
      rows.push({
        ...row,
        key: `classic-intervention:${releaseId}:${intervention.id}`,
        runKey: stage ? classicStageKey(releaseId, stage.id, latestDeployStep(stage)?.attempt) : row.runKey,
        title: intervention.name || row.title,
        kind: "Request",
        check: "Classic Manual Intervention",
        state: "Intervention Requested",
        date: intervention.createdOn,
        event: "intervention",
      });
    }
  }
  for (const approval of approved ? pending : []) {
    if (!isIdentity(approval.approver, viewer.eligible) || isIdentity(approval.approvedBy, viewer.personal)) continue;
    const attempt = approvalAttempt(approval);
    if (attempt && approvedAttempts.has(attempt)) continue;
    const definition = approval.releaseDefinition ?? releases.get(approval.release.id)?.releaseDefinition;
    rows.push({
      key: `classic-approval:${approval.id}`,
      runKey: approval.releaseEnvironment
        ? classicStageKey(approval.release.id, approval.releaseEnvironment.id, approval.attempt ?? undefined)
        : `release:${approval.release.id}`,
      pipelineId: definition && `release:${definition.id}`,
      pipeline: definition?.name ?? "Classic Releases",
      title: [approval.release.name ?? `Release ${approval.release.id}`, approval.releaseEnvironment?.name]
        .filter(Boolean)
        .join(" / "),
      kind: "Request",
      check: "Classic Approval",
      state: "Approval Requested",
      date: approval.createdOn,
      url: `${root}/_releaseProgress?_a=release-pipeline-progress&releaseId=${approval.release.id}`,
      event: "approval",
    });
  }
  for (const item of pending) {
    const attempt = approvalAttempt(item);
    if (!attempt) continue;
    const parent = releases.get(item.release.id);
    const stage = parent?.environments?.find((stage) => stage.id === item.releaseEnvironment?.id);
    if (!parent || !stage || lower(parent.status) === "abandoned") continue;
    const latestAttempt = Math.max(1, ...(stage.deploySteps?.map((step) => step.attempt ?? 1) ?? []));
    if (
      item.attempt !== latestAttempt ||
      ["Succeeded", "Partially Succeeded", "Failed", "Canceled"].includes(classify(stage.status))
    )
      continue;
    const key = classicStageKey(item.release.id, stage.id, latestAttempt);
    if (rows.some((row) => row.runKey === key && activePipeline(row))) continue;
    rows.push({
      ...releaseRow(parent),
      key: `classic-waiting:${item.id}`,
      runKey: key,
      approvedByMe: waitingApprovedAttempts.has(attempt),
      title: `${parent.name} / ${stage.name}`,
      kind: "Request",
      state: "Queued",
      check: "Classic Approval",
      date: item.createdOn,
    });
  }
  return {
    available: true,
    rows,
    notes: [
      ...(!approved ? ["Classic approval details could not be read. Active deployments remain visible."] : []),
      ...(details.some((item) => !item) ? ["Some classic releases awaiting approval could not be read."] : []),
    ],
  };
}
