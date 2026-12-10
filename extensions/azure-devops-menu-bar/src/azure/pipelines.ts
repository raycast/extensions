import { z } from "zod";
import { type EventKind, digest, segment } from "../config.ts";
import { ApiError, Azure, chunks, joinReads, mapBounded, unavailable } from "./http.ts";
import { identityKeys, normalizeId, ref, type Memberships } from "./reviews.ts";

export type State =
  | "Queued"
  | "Running"
  | "Succeeded"
  | "Partially Succeeded"
  | "Failed"
  | "Canceled"
  | "Cancellation Requested"
  | "Approval Requested"
  | "Permission Requested"
  | "Intervention Requested"
  | "Not Run"
  | "Unknown";

export const actionStates = new Set<State>([
  "Approval Requested",
  "Permission Requested",
  "Intervention Requested",
  "Cancellation Requested",
]);
export type PipelineKind =
  "Pipeline" | "Run" | "Environment Deployment" | "Classic Release" | "Release Stage" | "Request";
export interface PipelineRow {
  key: string;
  runKey?: string;
  approvedByMe?: boolean;
  pipelineId?: string;
  pipeline: string;
  title: string;
  kind: PipelineKind;
  state: State;
  result?: string;
  date?: string;
  branch?: string;
  user?: string;
  check?: string;
  url: string;
  event?: EventKind;
  finishedAt?: string;
}
export interface PipelineData {
  rows: PipelineRow[];
  activityVersion?: number;
  notes: string[];
  release: "available" | "unavailable";
  environments: "available" | "unavailable";
  approvals: "available" | "unavailable";
}

export const pipelineActivityVersion = 1;

export function activePipeline(row: PipelineRow) {
  return row.kind !== "Pipeline" && (actionStates.has(row.state) || row.state === "Running" || row.state === "Queued");
}

export function matchesPipelineVisibility(row: PipelineRow, includeApproved: boolean) {
  return includeApproved || !row.approvedByMe || actionStates.has(row.state);
}

export function pipelineMenuRows(rows: readonly PipelineRow[], includeApproved = true) {
  const requests = rows.filter((row) => row.kind !== "Pipeline" && actionStates.has(row.state));
  const seen = new Set(requests.map((row) => row.runKey ?? row.key));
  const approved = new Set(rows.filter((row) => row.approvedByMe).map((row) => row.runKey ?? row.key));
  const runs = new Set(
    rows.filter((row) => row.kind === "Run" && activePipeline(row)).map((row) => row.runKey ?? row.key),
  );
  return [
    ...requests,
    ...rows.filter((row) => {
      if (!activePipeline(row) || actionStates.has(row.state)) return false;
      const key = row.runKey ?? row.key;
      if (seen.has(key) || (!includeApproved && approved.has(key))) return false;
      if (row.kind === "Environment Deployment" && runs.has(key)) return false;
      seen.add(key);
      return true;
    }),
  ];
}

const lower = (value?: string) => value?.toLowerCase() ?? "";

export function classify(status?: string, result?: string): State {
  switch (lower(result)) {
    case "succeeded":
      return "Succeeded";
    case "succeededwithissues":
    case "partiallysucceeded":
      return "Partially Succeeded";
    case "failed":
      return "Failed";
    case "cancelled":
    case "canceled":
    case "abandoned":
      return "Canceled";
  }
  switch (lower(status)) {
    case "cancelling":
    case "canceling":
      return "Cancellation Requested";
    case "notstarted":
    case "postponed":
    case "queued":
    case "scheduled":
      return "Queued";
    case "inprogress":
    case "running":
    case "deploying":
      return "Running";
    case "succeeded":
      return "Succeeded";
    case "partiallysucceeded":
      return "Partially Succeeded";
    case "failed":
    case "rejected":
      return "Failed";
    case "cancelled":
    case "canceled":
    case "abandoned":
      return "Canceled";
    case "undefined":
    case "notdeployed":
      return "Not Run";
    default:
      return "Unknown";
  }
}

export function stateEvent(state: State): EventKind | undefined {
  switch (state) {
    case "Approval Requested":
      return "approval";
    case "Permission Requested":
      return "permission";
    case "Intervention Requested":
      return "intervention";
    case "Cancellation Requested":
      return "cancellation";
    case "Partially Succeeded":
    case "Failed":
      return "failed";
    case "Succeeded":
      return "succeeded";
    case "Canceled":
      return "canceled";
  }
}

const id = z.number().int().positive();
const named = z.object({ id, name: z.string() });
const entry = z.object({ id, name: z.string().optional() });
const message = z.object({ message: z.string().optional() });
const build = z.object({
  id,
  definition: named,
  buildNumber: z.string().optional(),
  status: z.string(),
  result: z.string().nullable().optional(),
  queueTime: z.string().optional(),
  startTime: z.string().optional(),
  finishTime: z.string().optional(),
  sourceBranch: z.string().optional(),
  requestedFor: ref.optional(),
  requestedBy: ref.optional(),
  validationResults: z.array(message).nullable().optional(),
});
const record = z.object({
  id: z.string(),
  identifier: z.string().nullish(),
  type: z.string().nullish(),
  refName: z.string().nullish(),
  name: z.string().optional(),
  state: z.string(),
  attempt: z.number().int().optional(),
  task: z.object({ name: z.string() }).nullable().optional(),
  details: z.object({ id: z.string() }).nullable().optional(),
  issues: z.array(message).nullable().optional(),
});
type TimelineRecord = z.infer<typeof record> & { inactive?: boolean };
const checkpointId = z.guid();

function currentTimelineRecords(records: TimelineRecord[]) {
  const current = new Map<string, TimelineRecord>();
  for (const record of records) {
    const key = record.identifier || record.id;
    if (!current.has(key) || (record.attempt ?? 1) >= (current.get(key)?.attempt ?? 1)) current.set(key, record);
  }
  return [...current.values()];
}

export function runRequests(row: PipelineRow, records: TimelineRecord[], validation: (string | undefined)[]) {
  const rows: PipelineRow[] = [];
  const approvalIds: string[] = [];
  const pendingApprovalIds: string[] = [];
  const current = currentTimelineRecords(records);
  for (const record of current) {
    const state = record.inactive ? "completed" : lower(record.state);
    if (lower(record.type ?? undefined) === "checkpoint.approval" && ["inprogress", "completed"].includes(state)) {
      const id = normalizeId(record.id);
      if (checkpointId.safeParse(id).success) {
        approvalIds.push(id);
        if (state === "inprogress") pendingApprovalIds.push(id);
      }
    }
    if (state !== "inprogress") continue;
    if (
      lower(record.refName ?? undefined) === "manualvalidation" ||
      lower(record.task?.name) === "manualvalidation" ||
      (!record.task && lower(record.name) === "manual validation")
    ) {
      rows.push({
        ...row,
        key: `${row.key}:validation:${record.identifier || record.id}:${record.attempt ?? 1}`,
        kind: "Request",
        check: "Manual Validation",
        state: "Intervention Requested",
        result: undefined,
        event: "intervention",
      });
    }
  }
  const patterns =
    /\b(?:not authorized (?:for use|to use|by this pipeline)|(?:has not|was not|is not) been authorized|is not authorized for use|authorize (?:this|the) (?:resource|pipeline)|needs permission to access (?:a|the|this) resource)\b/iu;
  const issues = [
    ...validation,
    ...current.filter((r) => !r.inactive).flatMap((r) => r.issues?.map((i) => i.message) ?? []),
  ];
  if (issues.some((issue) => issue && patterns.test(issue))) {
    rows.push({
      ...row,
      key: `${row.key}:resource-permission`,
      kind: "Request",
      check: "Resource Authorization (Inferred)",
      state: "Permission Requested",
      result: undefined,
      event: "permission",
    });
  }
  return { rows, approvalIds, pendingApprovalIds };
}

const approval = z.object({
  id: z.string(),
  status: z.string(),
  createdOn: z.string().optional(),
  blockedApprovers: z.array(ref).nullish(),
  steps: z
    .array(
      z.object({
        assignedApprover: ref.nullish(),
        actualApprover: ref.nullish(),
        status: z.string(),
      }),
    )
    .nullish(),
});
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
const environment = named;
const deployment = z.object({
  id,
  definition: entry.optional(),
  owner: entry.optional(),
  startTime: z.string().optional(),
  finishTime: z.string().optional(),
  result: z.string().nullable().optional(),
  stageName: z.string().optional(),
});
const paged = { project: true, paging: "token" } as const;
const releaseOptions = { ...paged, route: "release" } as const;

const isIdentity = (identity: z.infer<typeof ref> | null | undefined, keys: Set<string>) =>
  !!identity && identityKeys(identity).some((key) => keys.has(key));

function approvalViewer({ user, groups }: Memberships) {
  const identities = [user, ...groups];
  return {
    personal: new Set(identityKeys(user)),
    eligible: new Set(identities.flatMap(identityKeys)),
  };
}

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
  const definitions = await optional(() => api.list("release", "release/definitions", named, releaseOptions));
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
      optional(() => list({ minCreatedTime: new Date(now - 30 * 86_400_000).toISOString() })),
      // EnvironmentStatus flags: InProgress, Queued, Scheduled.
      optional(() => list({ environmentStatusFilter: 2 | 32 | 64 })),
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
    optional(loadReleases),
    optional(() => listApprovals("pending")),
  );
  if (!releaseData) return { available: false, rows: [] };
  const { releases, interventions, activeIds } = releaseData;
  const pending = approvalData?.filter((item) => lower(item.status) === "pending") ?? [];
  const missing = [...new Set(pending.map((item) => item.release.id))].filter((id) => !releases.has(id));
  const details = await mapBounded(missing, (id) =>
    optional(
      async () =>
        (await api.get("release", `release/releases/${id}`, release, { project: true, route: "release" })).data,
    ),
  );
  for (const item of details) if (item) releases.set(item.id, item);
  const releaseIds = [...new Set([...activeIds, ...pending.filter(approvalAttempt).map((item) => item.release.id)])];
  const approved =
    approvalData &&
    (await optional(async () =>
      (await mapBounded(chunks(releaseIds, 50), (batch) => listApprovals("approved", batch)))
        .flat()
        .filter((item) => lower(item.status) === "approved" && isIdentity(item.approvedBy, viewer.personal)),
    ));
  const approvedAttempts = new Set(approved?.map(approvalAttempt).filter((attempt) => attempt !== undefined));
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
          approved?.some(
            (approval) =>
              approval.release.id === item.id &&
              approval.releaseEnvironment?.id === stage.id &&
              approval.attempt === (step?.attempt ?? 1),
          ),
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
      approvedByMe: approvedAttempts.has(attempt),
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

async function optional<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    if (!unavailable(error)) throw error;
    return undefined;
  }
}

async function deployments(api: Azure) {
  const listLegacy = () => api.list("environment", "distributedtask/environments", environment, paged);
  const environments =
    (api.config.platform === "services"
      ? await optional(() =>
          api.list("environment", "pipelines/environments", environment, { ...paged, preview: 1, preferred: "7.2" }),
        )
      : undefined) ?? (await optional(listLegacy));
  if (!environments) return undefined;
  return optional(async () =>
    (
      await mapBounded(environments, async (env) =>
        (
          await api.list(
            "environment",
            `distributedtask/environments/${env.id}/environmentdeploymentrecords`,
            deployment,
            {
              ...paged,
              topKey: "top",
              pageSize: 25,
              recentPages: 1,
            },
          )
        ).map((record): PipelineRow => {
          const state = classify(record.finishTime ? undefined : "inProgress", record.result ?? undefined);
          return {
            key: `env:${env.id}:${record.id}`,
            runKey: record.owner && `build:${record.owner.id}`,
            pipelineId: record.definition && `build:${record.definition.id}`,
            pipeline: record.definition?.name ?? env.name,
            title: [env.name, record.stageName, record.owner?.name].filter(Boolean).join(" / "),
            kind: "Environment Deployment",
            state,
            result: record.result ?? undefined,
            date: record.startTime ?? record.finishTime,
            url: `${api.config.projectRoot}/_environments/${env.id}?view=deployments`,
          };
        }),
      )
    ).flat(),
  );
}

function runRow(api: Azure, item: z.infer<typeof build>): PipelineRow {
  const root = api.config.projectRoot;
  const state = classify(item.status, item.result ?? undefined);
  return {
    key: `build:${item.id}`,
    runKey: `build:${item.id}`,
    pipelineId: `build:${item.definition.id}`,
    pipeline: item.definition.name,
    title: item.buildNumber ? `${item.definition.name} #${item.buildNumber}` : `${item.definition.name} #${item.id}`,
    kind: "Run",
    state,
    result: item.result && lower(item.result) !== "none" ? item.result : undefined,
    date: item.queueTime ?? item.startTime ?? item.finishTime,
    finishedAt: item.finishTime,
    branch: item.sourceBranch,
    user: item.requestedFor?.displayName ?? item.requestedBy?.displayName,
    url: `${root}/_build/results?buildId=${item.id}&view=results`,
    event: stateEvent(state),
  };
}

async function liveBuilds(api: Azure, now: number, membership: Memberships) {
  const live = await api.list("build", "build/builds", build, {
    ...paged,
    query: { statusFilter: "inProgress,notStarted,postponed,cancelling" },
  });
  const rows: PipelineRow[] = [];
  const timelines = await mapBounded(live, async (item) => {
    let records: TimelineRecord[] = [];
    if (["inprogress", "cancelling"].includes(lower(item.status))) {
      const loadTimeline = async (suffix = "") => {
        const { data } = await api.get(
          "build",
          `build/builds/${item.id}/timeline${suffix}`,
          z.object({ records: z.array(record) }),
          {
            project: true,
          },
        );
        return data.records;
      };
      try {
        records = currentTimelineRecords(await loadTimeline());
      } catch (error) {
        // A just-started build may not have published its first timeline yet.
        const absent = error instanceof Error && "status" in error && error.status === 404;
        const age = now - Date.parse(item.startTime ?? item.queueTime ?? "");
        if (!absent || !(age >= 0 && age < 120_000)) throw error;
      }
      const visited = new Set<string>();
      for (let index = 0; index < records.length; index++) {
        const parent = records[index];
        if (!parent.details || visited.has(parent.details.id)) continue;
        if (visited.size >= 20) throw new ApiError("build", 0, "A run exceeded the nested timeline safety limit.");
        visited.add(parent.details.id);
        // Completed parents contribute approval evidence, never new requests.
        const inactive = parent.inactive || lower(parent.state) === "completed";
        records.push(
          ...currentTimelineRecords(await loadTimeline(`/${segment(parent.details.id)}`)).map((record) => ({
            ...record,
            inactive,
          })),
        );
      }
    }
    const run = runRow(api, item);
    return { run, ...runRequests(run, records, item.validationResults?.map((item) => item.message) ?? []) };
  });
  const checkpointRuns = new Map<string, PipelineRow | undefined>();
  const pendingCheckpoints = new Set(timelines.flatMap((timeline) => timeline.pendingApprovalIds));
  for (const timeline of timelines) {
    rows.push(...timeline.rows);
    for (const id of timeline.approvalIds) {
      if (!checkpointRuns.has(id)) checkpointRuns.set(id, timeline.run);
      else if (checkpointRuns.get(id)?.key !== timeline.run.key) checkpointRuns.set(id, undefined);
    }
  }
  const approvalIds = [...checkpointRuns].filter(([, run]) => run !== undefined).map(([id]) => id);
  const viewer = approvalViewer(membership);
  const approvals = await optional(async () =>
    (
      await mapBounded(chunks(approvalIds, 50), (ids) =>
        api.list("checks", "pipelines/approvals", approval, {
          ...paged,
          topKey: "top",
          query: { approvalIds: ids.join(","), $expand: "steps" },
        }),
      )
    ).flat(),
  );
  const unresolved = new Set(approvalIds);
  const approvedRuns = new Set<string>();
  if (approvals) {
    for (const item of approvals) {
      const id = normalizeId(item.id);
      const run = checkpointRuns.get(id);
      if (!run) continue;
      if (
        item.steps?.some(
          (step) => lower(step.status) === "approved" && isIdentity(step.actualApprover, viewer.personal),
        )
      )
        approvedRuns.add(run.key);
      if (lower(item.status) !== "pending" || item.steps?.length) unresolved.delete(id);
      if (
        !pendingCheckpoints.has(id) ||
        lower(item.status) !== "pending" ||
        item.blockedApprovers?.some((identity) => isIdentity(identity, viewer.personal)) ||
        item.steps?.some(
          (step) => lower(step.status) === "approved" && isIdentity(step.actualApprover, viewer.personal),
        ) ||
        !item.steps?.some(
          (step) => lower(step.status) === "pending" && isIdentity(step.assignedApprover, viewer.eligible),
        )
      )
        continue;
      rows.push({
        ...run,
        key: `approval:${id}`,
        kind: "Request",
        state: "Approval Requested",
        check: "YAML Approval",
        date: item.createdOn ?? run.date,
        result: undefined,
        event: "approval",
      });
    }
  }
  return {
    live,
    rows,
    approvals,
    approvedRuns,
    hasUnverifiedApprovals: unresolved.size > 0 || checkpointRuns.size > approvalIds.length,
  };
}

async function buildPipelines(api: Azure, now: number, membership: Memberships) {
  const [definitions, liveData, latest] = await joinReads(
    api.list("build", "build/definitions", named, {
      ...paged,
      query: { queryOrder: "lastModifiedDescending" },
    }),
    liveBuilds(api, now, membership),
    api.list("build", "build/builds", build, {
      ...paged,
      query: { maxBuildsPerDefinition: 20, queryOrder: "queueTimeDescending", statusFilter: "completed" },
    }),
  );
  const runs = new Map([...latest, ...liveData.live].map((item) => [item.id, item]));
  const rows: PipelineRow[] = definitions.map((definition) => ({
    key: `definition:${definition.id}`,
    pipelineId: `build:${definition.id}`,
    pipeline: definition.name,
    title: definition.name,
    kind: "Pipeline",
    state: "Not Run",
    url: `${api.config.projectRoot}/_build?definitionId=${definition.id}`,
  }));
  rows.push(
    ...[...runs.values()].map((item) => ({
      ...runRow(api, item),
      approvedByMe: liveData.approvedRuns.has(`build:${item.id}`),
    })),
    ...liveData.rows,
  );
  return { rows, approvals: liveData.approvals, hasUnverifiedApprovals: liveData.hasUnverifiedApprovals };
}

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

export function requestSignature(row: PipelineRow) {
  return digest(JSON.stringify([row.event, row.key]));
}
