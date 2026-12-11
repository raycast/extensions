import { z } from "zod";
import { segment } from "../config.ts";
import { classify, stateEvent, type PipelineRow } from "../pipeline-state.ts";
import { ApiError, Azure, chunks, joinReads, mapBounded, optionalRead } from "./http.ts";
import { approvalViewer, isIdentity, normalizeId, ref, type Memberships } from "./identity.ts";

const lower = (value?: string) => value?.toLowerCase() ?? "";
const id = z.number().int().positive();
const named = z.object({ id, name: z.string() });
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
const paged = { project: true, paging: "token" } as const;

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
  const approvals = await optionalRead(async () =>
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
      const approvedByMe = item.steps?.some(
        (step) => lower(step.status) === "approved" && isIdentity(step.actualApprover, viewer.personal),
      );
      const pending = lower(item.status) === "pending";
      if (approvedByMe && pending && pendingCheckpoints.has(id)) approvedRuns.add(run.key);
      if (!pending || item.steps?.length) unresolved.delete(id);
      if (
        !pendingCheckpoints.has(id) ||
        !pending ||
        item.blockedApprovers?.some((identity) => isIdentity(identity, viewer.personal)) ||
        approvedByMe ||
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

export async function buildPipelines(api: Azure, now: number, membership: Memberships) {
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
