import { useEffect, useState } from "react";
import { Action, ActionPanel, Color, Detail, Icon, environment, Keyboard } from "@raycast/api";
import { usePoll } from "../live";
import { useCachedPromise } from "@raycast/utils";
import { showJob, streamJobMetrics } from "../slurm";
import {
  type GpuSample,
  type MetricSample,
  type RunStats,
  accumulate,
  parseMetricStream,
  windowAvg,
  windowSeconds,
} from "../metrics";
import { DEMO_MODE, isDemoHost, mockMetricSample } from "../demo";
import {
  type ChartRow,
  type ListRow,
  type ListSection,
  listChart,
  queueStrip,
  type StripJob,
  utilizationChart,
} from "../util-chart";
import { fetchGpuDashboard, gpusForJob, type DashboardGpu } from "../gpu-dashboard";
import {
  type DependencyTarget,
  type PendingJob,
  type QueueSnapshot,
  type RunningJob,
  dependencyTargets,
  fairshareOf,
  factorsOf,
  fetchQueueSnapshot,
  queueStanding,
} from "../queue";
import {
  cleanReason,
  explainPendingReason,
  formatDuration,
  formatGpuAlloc,
  formatMemTres,
  formatPct,
  formatAbsolute,
  formatRelative,
  formatSlurmClock,
  formatWhen,
  jobTiming,
  parseSlurmDateTime,
  stateColor,
} from "../format";
import { type SitePolicy, useSitePolicies } from "../site";
import { fairshareNote, metricsErrorText, noStartReason } from "../explain";
import { NOT_FOUND_MARK, OUT_MARK, unwrapStderr } from "../remote";

// Shared job detail used by My Jobs, All Jobs and the node drill-down.
//
// Constraint: everything fits on one screen of Raycast's Detail view without
// scrolling. The sidebar holds only the fixed facts (≈ 8 rows); everything that
// grows with the job lives in the wider markdown body: live utilization (one
// table row per GPU) for running jobs, and for pending jobs where they stand in
// the queue and exactly which jobs they wait for (capped at MAX_WAIT_ROWS).
const MAX_WAIT_ROWS = 4;

const M = Detail.Metadata;

export function JobDetailView({ host, jobId, owned = false }: { host: string; jobId: string; owned?: boolean }) {
  // Errors stay silent: the first-load failure renders in the body, and a failed
  // background tick (e.g. the job aged out of slurmctld) keeps the last good view.
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (h: string, id: string) => showJob(h, id),
    [host, jobId],
    { keepPreviousData: true, onError: () => {} },
  );
  const fields = data?.fields;
  const state = (fields?.JobState ?? "").toUpperCase();
  const running = state.startsWith("RUNNING");
  const pending = state.startsWith("PENDING");

  // A running job's elapsed / remaining tick every second; a pending job's
  // "starts in …" every 30 s, matching its refresh.
  const now = useNow(running ? 1000 : pending ? 30_000 : null);

  // Queue context only matters while pending: priority, position, blockers.
  const {
    data: queue,
    isLoading: queueLoading,
    error: queueError,
    revalidate: revalidateQueue,
  } = useCachedPromise(
    (h: string, id: string) => fetchQueueSnapshot(h, { jobId: id, withRunning: true }),
    [host, jobId],
    { execute: pending, keepPreviousData: true, onError: () => {} },
  );

  // Live while the job is alive: state changes (pending → configuring → running
  // → completing → done) show up on their own. Only final states stop polling.
  usePoll(revalidate, pending ? 30_000 : 15_000, !data || !isFinalState(state));
  usePoll(revalidateQueue, 30_000, pending);

  const utilization = useUtilization(host, jobId, running, owned);
  // Cluster settings, only to explain data the cluster doesn't provide.
  const policy = useSitePolicies([host])[host] ?? null;

  const displayId = fields ? displayJobId(fields, jobId) : jobId;
  const user = userName(fields?.UserId);

  const markdown = !fields
    ? error
      ? `_Couldn't load job ${jobId}: ${escapeMd(error.message.split("\n")[0])}_`
      : ""
    : buildMarkdown({
        fields,
        jobId,
        pending,
        running,
        queue: queue ?? null,
        user,
        owned,
        now,
        queueLoading,
        queueError: queueError?.message ?? null,
        policy,
        utilization,
      });

  return (
    <Detail
      isLoading={(isLoading && !data) || (pending && queueLoading && !queue)}
      navigationTitle={`Job ${displayId} — ${host}`}
      markdown={markdown}
      metadata={fields ? <JobMetadata jobId={jobId} fields={fields} now={now} queue={queue ?? null} /> : undefined}
      actions={
        <ActionPanel>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              revalidate();
              if (pending) revalidateQueue();
            }}
          />
          <ActionPanel.Section>
            <Action.CopyToClipboard title="Copy Job ID" content={displayId} shortcut={Keyboard.Shortcut.Common.Copy} />
            {meaningful(fields?.StdOut) ? (
              <Action.CopyToClipboard title="Copy Output Path" content={meaningful(fields?.StdOut)} />
            ) : null}
            {meaningful(fields?.WorkDir) ? (
              <Action.CopyToClipboard title="Copy Working Directory" content={meaningful(fields?.WorkDir)} />
            ) : null}
            {meaningful(fields?.Command) ? (
              <Action.CopyToClipboard title="Copy Command" content={meaningful(fields?.Command)} />
            ) : null}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

// ---------- markdown body ----------

function buildMarkdown({
  fields,
  jobId,
  pending,
  running,
  queue,
  owned,
  now,
  queueLoading,
  queueError,
  policy,
  utilization,
}: {
  fields: Record<string, string>;
  jobId: string;
  pending: boolean;
  running: boolean;
  queue: QueueSnapshot | null;
  user: string;
  owned: boolean;
  now: number;
  queueLoading: boolean;
  queueError: string | null;
  policy: SitePolicy | null;
  utilization: Utilization;
}): string {
  const parts = [`### ${escapeMd(fields.JobName || `Job ${jobId}`)}`];

  // Every view's body is the one thing the sidebar can't show; state, timing,
  // place and resources live in the sidebar only.
  if (running) {
    parts.push(utilizationMarkdown(utilization));
    return parts.join("\n\n");
  }
  if (!pending) return parts.join("\n\n");

  if (!queue) {
    const why = queueError ? `: ${escapeMd(queueError.split("\n")[0])}` : ".";
    parts.push(queueLoading ? "_Loading queue…_" : `_Queue information unavailable${why}_`);
    return parts.join("\n\n");
  }

  const standing = queueStanding(queue, jobId);
  const job = standing?.job;
  if (!standing || !job) {
    parts.push("_This job is no longer in the pending queue — refresh with ⌘R._");
    return parts.join("\n\n");
  }

  // Plain-language answer first: when will it start? Then where it stands in
  // line (a strip of tiles, not numbers), then the concrete things it waits
  // for. Priority arithmetic stays out of the way — at most one sentence on
  // fairshare when that's what holds it back.
  const deps = dependencyTargets(queue, job.dependency);
  const start = parseSlurmDateTime(job.estStart);
  if (!start) {
    const why = noStartReason(policy);
    parts.push(why ? `**No start estimate** · _${why}_` : "**No start estimate yet**");
  } else if (start.getTime() - now < 60_000) parts.push("**Should start any moment**");
  else parts.push(`**Expected to start ${formatRelative(start, now)}** · ${formatAbsolute(start, now)}`);

  if (deps.length) {
    parts.push(listChart([dependencySection(deps, now)], { appearance: environment.appearance, title: "Waiting for" }));
    return parts.join("\n\n");
  }

  if (!standing.competing || standing.position == null) {
    const reason = cleanReason(fields.Reason);
    const gloss = reason ? explainPendingReason(reason) : null;
    parts.push(gloss ? `${gloss}.` : `Not competing for nodes yet${reason ? ` (${reason})` : ""}.`);
    return parts.join("\n\n");
  }

  const owner = job.user;
  const strip = (j: PendingJob): StripJob => ({ mine: j.user === owner, start: shortStart(j.estStart, now) });
  parts.push(
    queueStrip({
      ahead: standing.ahead.map(strip),
      behind: standing.behind.map(strip),
      self: owned ? "you" : "this",
      mineLabel: owned ? "your jobs" : `${owner}'s jobs`,
      appearance: environment.appearance,
    }),
  );

  const line = [...standing.ahead, job, ...standing.behind];
  // Points (fairshare + QoS) when sprio has them, else plain fairshare: one
  // metric or the other, never both.
  const fs = priorityShareSection(queue, line, job) ?? fairshareSection(queue, line, job);
  if (fs) parts.push(listChart([fs], { appearance: environment.appearance, title: "Fairshare" }));
  else {
    const note = fairshareNote(queue, policy, line, job);
    if (note) parts.push(`_${note}_`);
  }
  return parts.join("\n\n");
}

// What sets the order in this line, in Slurm's own priority points (the unit of
// the Priority in the sidebar): the fairshare term plus the QoS term, from
// sprio. One row per association × QoS — fairshare is per association, the QoS
// bonus per QoS, so this is the smallest grouping whose rows actually differ.
// The bar stacks fairshare (solid) and QoS (light); the number is their sum.
// Age and other terms are left out: they belong to single jobs, not to a user.
// Null when sprio has nothing for this job's line (priority/basic, sprio
// missing or refused); the caller then falls back to plain fairshare.
function priorityShareSection(queue: QueueSnapshot, line: PendingJob[], self: PendingJob): ListSection | null {
  type Row = { user: string; account: string; qos: string; fs: number; q: number };
  const rows = new Map<string, Row>();
  for (const j of line) {
    const f = factorsOf(queue, j.jobId);
    if (!f) continue;
    const key = `${j.account}|${j.user}|${j.qos}`;
    if (!rows.has(key)) rows.set(key, { user: j.user, account: j.account, qos: j.qos, fs: f.fairshare, q: f.qos });
  }
  const all = [...rows.values()].sort((a, b) => b.fs + b.q - (a.fs + a.q));
  const selfKey = (r: Row) => r.user === self.user && r.account === self.account && r.qos === self.qos;
  if (all.length < 2 || !all.some(selfKey)) return null;

  const anyQos = all.some((r) => r.q > 0);
  const manyQos = new Set(all.map((r) => r.qos)).size > 1;
  const userAccounts = new Map<string, Set<string>>();
  for (const r of all) userAccounts.set(r.user, (userAccounts.get(r.user) ?? new Set()).add(r.account));
  const manyAccounts = [...userAccounts.values()].some((a) => a.size > 1);

  const best = Math.max(1, all[0].fs + all[0].q);
  let shown = all.slice(0, MAX_WAIT_ROWS);
  if (!shown.some(selfKey)) shown = [...shown.slice(0, MAX_WAIT_ROWS - 1), all.find(selfKey)!];
  return {
    title: anyQos ? "Fairshare + QoS priority in this line" : "Fairshare priority in this line",
    rows: shown.map(
      (r): ListRow => ({
        id: r.user,
        sub: manyAccounts ? r.account : undefined,
        fraction: r.fs / best,
        extraFraction: r.q / best,
        tone: r.user === self.user ? "purple" : "blue",
        value: Math.round(r.fs + r.q).toLocaleString("en-US"),
        extra: manyQos ? r.qos : undefined,
        highlight: selfKey(r),
      }),
    ),
    more: all.length - shown.length,
  };
}

// Fallback without sprio: fairshare of the users with jobs in this line, best first (higher fairshare
// → higher priority), the owner highlighted. The value is Slurm's normalized
// fairshare (0–1, as sshare prints it), not sprio's weighted points: the same
// number scaled by the site's PriorityWeightFairShare. Bars are relative to the
// best value in the line (raw values are often all < 0.1). At most
// MAX_WAIT_ROWS rows; the owner is always shown.
function fairshareSection(queue: QueueSnapshot, line: PendingJob[], self: PendingJob): ListSection | null {
  // One row per association (account × user) with jobs in this line. QoS is
  // deliberately not a dimension: it adds its own priority term but never
  // changes fairshare, so splitting by QoS only repeated the same number.
  type Row = { user: string; account: string; fs: number };
  const rows = new Map<string, Row>();
  for (const j of line) {
    const fs = fairshareOf(queue, j);
    if (fs == null) continue;
    rows.set(`${j.account}|${j.user}`, { user: j.user, account: j.account, fs });
  }
  const all = [...rows.values()].sort((a, b) => b.fs - a.fs);
  const selfKey = (r: Row) => r.user === self.user && r.account === self.account;
  if (all.length < 2 || !all.some(selfKey)) return null;

  const userAccounts = new Map<string, Set<string>>();
  for (const r of all) userAccounts.set(r.user, (userAccounts.get(r.user) ?? new Set()).add(r.account));
  const manyAccounts = [...userAccounts.values()].some((a) => a.size > 1);

  const best = Math.max(1e-6, all[0].fs);
  let shown = all.slice(0, MAX_WAIT_ROWS);
  if (!shown.some(selfKey)) shown = [...shown.slice(0, MAX_WAIT_ROWS - 1), all.find(selfKey)!];
  return {
    title: "Fairshare in this line",
    rows: shown.map(
      (r): ListRow => ({
        id: r.user,
        sub: manyAccounts ? r.account : undefined,
        fraction: r.fs / best,
        tone: r.user === self.user ? "purple" : "blue",
        value: r.fs.toFixed(3),
        highlight: selfKey(r),
      }),
    ),
    more: all.length - shown.length,
  };
}

// Compact estimated start for a strip tile: "now", "45m", "3h", "2d"; "" when
// Slurm has no estimate.
function shortStart(raw: string, now: number): string {
  const d = parseSlurmDateTime(raw);
  if (!d) return "";
  const sec = (d.getTime() - now) / 1000;
  if (sec < 60) return "now";
  if (sec < 3600) return `${Math.round(sec / 60)}m`;
  if (sec < 86_400) return `${Math.round(sec / 3600)}h`;
  return `${Math.round(sec / 86_400)}d`;
}

// Fraction of a running job's wallclock already used (start → time-limit end).
function runFraction(r: RunningJob, now: number): number | null {
  const start = parseSlurmDateTime(r.startTime);
  const end = parseSlurmDateTime(r.endTime);
  if (!start || !end || end.getTime() <= start.getTime()) return null;
  return (now - start.getTime()) / (end.getTime() - start.getTime());
}

function endsIn(r: RunningJob, now: number): string {
  const end = parseSlurmDateTime(r.endTime);
  return end ? formatRelative(end, now) : "—";
}

function endsAt(r: RunningJob, now: number): string {
  const end = parseSlurmDateTime(r.endTime);
  if (!end) return "";
  const abs = formatAbsolute(end, now);
  // The chart's last column is narrow: within the coming week the weekday says
  // enough ("Sun 00:35" rather than "Sun Dec 13 00:35").
  const m = /^(\w{3}) \w{3} \d{1,2} (\d{2}:\d{2})$/.exec(abs);
  return m && end.getTime() - now < 6 * 86_400_000 ? `${m[1]} ${m[2]}` : abs;
}

function dependencySection(deps: DependencyTarget[], now: number): ListSection {
  const shown = deps.slice(0, MAX_WAIT_ROWS);
  return {
    title: "Depends on · time limit used, ends",
    rows: shown.map((d): ListRow => {
      if (d.running) {
        return {
          id: d.jobId,
          sub: d.running.user,
          fraction: runFraction(d.running, now),
          tone: "green",
          value: endsIn(d.running, now),
          extra: endsAt(d.running, now),
        };
      }
      if (d.pending) {
        return {
          id: d.jobId,
          sub: d.pending.user,
          fraction: null,
          tone: "grey",
          value: `pending`,
          extra: d.pending.reason || "",
        };
      }
      return { id: d.jobId, fraction: 1, tone: "grey", value: "finished" };
    }),
    more: deps.length - shown.length,
  };
}

// ---------- metadata sidebar ----------

function JobMetadata({
  jobId,
  fields,
  now,
  queue,
}: {
  jobId: string;
  fields: Record<string, string>;
  now: number;
  queue: QueueSnapshot | null;
}) {
  const state = (fields.JobState ?? "").toUpperCase();
  const running = state.startsWith("RUNNING");
  const pending = state.startsWith("PENDING");
  const t = jobTiming(fields, now);

  // scontrol exposes the resources as AllocTRES (running) / ReqTRES (pending).
  // A pending job's AllocTRES is the literal "(null)" (truthy!), so skip
  // placeholders rather than letting them short-circuit the fallback.
  const tres = meaningful(fields.AllocTRES, fields.ReqTRES, fields.TRES);
  const exitCode = exitStatus(fields.ExitCode);
  const reason = cleanReason(fields.Reason);
  const nodeList = meaningful(fields.NodeList);
  const limit = formatSlurmClock(fields.TimeLimit);
  const resources = [formatGpuAlloc(tres), fields.NumCPUs ? `${fields.NumCPUs} CPU` : "", formatMemTres(tres)]
    .filter(Boolean)
    .join(" · ");
  const prio = pending ? ((queue ? queueStanding(queue, jobId)?.job.priority : null) ?? toInt(fields.Priority)) : null;

  return (
    <M>
      <M.TagList title="State">
        <M.TagList.Item text={state || "—"} color={stateColor(state)} />
        {reason && pending ? <M.TagList.Item text={reason} color={Color.Yellow} /> : null}
        {exitCode && !running && !pending ? <M.TagList.Item text={`exit ${exitCode}`} color={Color.Red} /> : null}
      </M.TagList>

      {pending ? (
        <>
          {/* The body leads with the expected start when the queue is loaded. */}
          {!queue ? (
            <M.Label
              title="Est. Start"
              text={t.start ? formatWhen(t.start, now) : "not yet estimated"}
              icon={Icon.Clock}
            />
          ) : null}
          {prio != null ? <M.Label title="Priority" text={fmtInt(prio)} icon={Icon.LevelMeter} /> : null}
        </>
      ) : running ? (
        <>
          <M.Label
            title="Runtime"
            text={`${t.elapsedSec != null ? formatDuration(t.elapsedSec) : "—"} / ${limit}${
              t.progress != null ? ` · ${formatPct(t.progress * 100)}` : ""
            }`}
            icon={Icon.Clock}
          />
          <M.Label title="Time Limit At" text={formatWhen(t.end, now)} />
        </>
      ) : (
        <>
          <M.Label title="Runtime" text={t.elapsedSec != null ? formatDuration(t.elapsedSec) : "—"} icon={Icon.Clock} />
          <M.Label title="Ended" text={formatWhen(t.end, now)} />
        </>
      )}

      <M.Label title="Resources" text={resources || "—"} icon={Icon.ComputerChip} />
      <M.Label
        title={pending ? "Partition" : "Where"}
        text={pending ? fields.Partition || "—" : [nodeList, fields.Partition].filter(Boolean).join(" · ") || "—"}
        icon={Icon.HardDrive}
      />
      {pending ? <M.Label title="Time Limit" text={limit} /> : null}
      <M.Label title="Owner" text={userName(fields.UserId)} icon={Icon.Person} />
    </M>
  );
}

// ---------- live utilization ----------
//
// Preferred: the cluster-side GPU dashboard (gpu-dashboard.ts), which reads the
// GPU devices directly and works for *anyone's* job.
//
// Fallback: a persistent `srun --overlap` step (streamJobMetrics) emitting one
// tick per second; we show the trailing ≤30 s window. It needs job ownership,
// so it only runs where there is no dashboard.
//
// CPU/RAM always comes from the stream, for owned jobs: the dashboard has no
// per-job cgroup figures.
//
// Rendered in the main (markdown) panel as one table row per GPU rather than in
// the sidebar: the sidebar is narrow and scrolls as soon as a job has more than
// a couple of GPUs, the main panel has room for an 8-GPU table.

type GpuUtilRow = { label: string; util: number | null; vramPct: number | null; vramUsedGiB: number | null };

type Utilization =
  | { kind: "loading"; text: string }
  | { kind: "unavailable"; text: string }
  | {
      kind: "ok";
      source: string; // "GPU dashboard" / "last 30s"
      gpus: GpuUtilRow[];
      vramTotalGiB: number | null;
      blindNodes: string[];
      host: { cpu: number | null; ram: number | null } | "starting" | { unavailable: string } | null; // null = not available (not your job)
    };

function useUtilization(host: string, jobId: string, running: boolean, owned: boolean): Utilization {
  // Polled rather than streamed: the dashboard samples on its own cadence.
  const {
    data: dash,
    isLoading,
    revalidate,
  } = useCachedPromise((h: string) => fetchGpuDashboard(h), [host], {
    execute: running,
    keepPreviousData: true,
    onError: () => {},
  });

  usePoll(revalidate, 10_000, running);

  // Wait for the probe before deciding, so we never spawn an srun step on a
  // cluster whose dashboard would have answered.
  const probed = dash !== undefined || !isLoading;
  const gpus = dash ? gpusForJob(dash, jobId) : [];
  // The stream runs for your own running jobs: it supplies everything when
  // there's no dashboard, and only CPU/RAM when there is.
  const { samples, error, winSec, sinceWindow } = useJobMetrics(host, jobId, running && owned && probed);

  const hostStats = (): Extract<Utilization, { kind: "ok" }>["host"] => {
    if (!owned) return null;
    if (!samples.length) return error ? { unavailable: metricsErrorText(error) } : "starting";
    return {
      cpu: windowAvg(samples, sinceWindow, (s) => s.cpu),
      ram: windowAvg(samples, sinceWindow, (s) => s.ram),
    };
  };

  if (!probed) return { kind: "loading", text: "Loading utilization…" };

  if (gpus.length) {
    // The node only joins the label when the job spans several (every node has a GPU 0).
    const multiNode = new Set(gpus.map((g) => g.node)).size > 1;
    const total = gpus.find((g) => g.gpu.memTotalMiB)?.gpu.memTotalMiB ?? null;
    return {
      kind: "ok",
      source: "GPU dashboard",
      gpus: gpus.map(({ node, gpu }) => ({
        label: multiNode ? `${node} / ${gpu.index}` : `${gpu.index}`,
        util: gpu.util,
        vramPct: vramPct(gpu),
        vramUsedGiB: gpu.memUsedMiB == null ? null : gpu.memUsedMiB / 1024,
      })),
      vramTotalGiB: total == null ? null : total / 1024,
      // nvidia-smi on the node returned N/A for these GPUs (seen in the wild:
      // util/temp/power null, procs "[N/A]") — a node- or job-side fault, not an
      // idle GPU, so it's called out rather than rendered as an empty bar.
      blindNodes: [...new Set(gpus.filter((g) => g.gpu.util == null).map((g) => g.node))],
      host: hostStats(),
    };
  }

  if (!owned)
    return { kind: "unavailable", text: "Live utilization is only available for your own jobs on this cluster." };
  if (!samples.length) {
    return error
      ? { kind: "unavailable", text: metricsErrorText(error) }
      : { kind: "loading", text: "Starting metrics stream…" };
  }
  return {
    kind: "ok",
    source: `last ${winSec}s`,
    gpus: gpuList(samples).map((g) => ({
      label: `${g.index}`,
      util: windowAvg(samples, sinceWindow, (s) => gpuPick(s, g.index, "util")),
      vramPct: windowAvg(samples, sinceWindow, (s) => gpuPick(s, g.index, "memPct")),
      vramUsedGiB: null,
    })),
    vramTotalGiB: null,
    blindNodes: [],
    host: hostStats(),
  };
}

function vramPct(gpu: DashboardGpu): number | null {
  if (gpu.memUsedMiB == null || !gpu.memTotalMiB) return null;
  return (gpu.memUsedMiB / gpu.memTotalMiB) * 100;
}

function utilizationMarkdown(u: Utilization): string {
  if (u.kind !== "ok") return `_${u.text}_`;
  const parts: string[] = [];
  if (u.blindNodes.length) {
    parts.push(`⚠️ nvidia-smi reports **N/A** on ${u.blindNodes.join(", ")} — no GPU readings for this job.`);
  }
  const total = u.vramTotalGiB != null ? Math.round(u.vramTotalGiB) : null;
  const rows: ChartRow[] = u.gpus.map((g) => ({
    label: /^\d+$/.test(g.label) ? `GPU ${g.label}` : g.label,
    compute: g.util,
    memory: g.vramPct,
    memoryText: g.vramUsedGiB != null && total != null ? `${Math.round(g.vramUsedGiB)} / ${total} GB` : undefined,
  }));
  const host: ChartRow | null =
    u.host && u.host !== "starting" && !("unavailable" in u.host)
      ? { label: "CPU / RAM", compute: u.host.cpu, memory: u.host.ram }
      : null;
  if (rows.length || host) {
    parts.push(
      utilizationChart(rows, { appearance: environment.appearance, host, title: `Utilization · ${u.source}` }),
    );
  }
  if (u.host === "starting") parts.push("_CPU / RAM: starting metrics stream…_");
  else if (u.host && "unavailable" in u.host) parts.push(`_CPU / RAM: ${u.host.unavailable}_`);
  return parts.join("\n\n");
}

// Cap on retained samples (~5 min at 1 Hz). Only the trailing window and the
// "latest GPU set" lookups read this array, so the cap never truncates the run
// average — that comes from the RunStats accumulator, which folds in every tick.
const MAX_SAMPLES = 300;

// The `srun --overlap` stream as a hook, so both consumers can share it: the
// stream-only pane (no dashboard on this cluster) and the dashboard pane, which
// wants nothing from it but the cgroup CPU/RAM series.
//
// `enabled` gates the whole subscription rather than the call site, because
// whether we want the stream depends on `owned` — and a conditional hook is not
// an option. Disabled, it never spawns anything.
function useJobMetrics(host: string, jobId: string, enabled: boolean) {
  const [samples, setSamples] = useState<MetricSample[]>([]);
  const [stats, setStats] = useState<RunStats>(() => new Map());
  const [openedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    // Demo mode: no srun stream to attach to — feed fixed samples on the same
    // 1 Hz cadence so the run / window averages render with stable values.
    if (DEMO_MODE && isDemoHost(host)) {
      const push = () => {
        const s = mockMetricSample(host, jobId);
        if (!s) return;
        setSamples((prev) => [...prev, s].slice(-MAX_SAMPLES));
        setStats((prev) => accumulate(prev, [s]));
      };
      push();
      const demoTick = setInterval(() => {
        push();
        setNow(Date.now());
      }, 1000);
      return () => clearInterval(demoTick);
    }

    const proc = streamJobMetrics(host, jobId);
    let buffer = "";
    proc.stdout?.on("data", (chunk: Buffer) => {
      const { samples: parsed, rest } = parseMetricStream(buffer + chunk.toString());
      buffer = rest;
      if (!parsed.length) return;
      setSamples((prev) => [...prev, ...parsed].slice(-MAX_SAMPLES));
      setStats((prev) => accumulate(prev, parsed));
    });
    // Before the marker, stderr is the user's startup files talking, never an
    // srun failure; if the marker never comes, the SSH call itself failed.
    let stderr = "";
    proc.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
      if (!stderr.includes(OUT_MARK)) return;
      const text = unwrapStderr(stderr).trim();
      if (text) setError(text);
    });
    proc.on("close", () => {
      if (stderr.includes(NOT_FOUND_MARK)) setError("srun: command not found");
      else if (!stderr.includes(OUT_MARK) && stderr.trim()) setError(stderr.trim());
    });
    // Re-render every second so the trailing window slides and grows live.
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(tick);
      try {
        proc.kill("SIGTERM");
      } catch {
        /* ignore */
      }
    };
  }, [host, jobId, enabled]);

  const winSec = windowSeconds(openedAt, now);
  return { samples, stats, error, winSec, sinceWindow: now - winSec * 1000 };
}

// The GPU samples from the most recent tick that has any — gives the allocated
// GPU set without assuming a contiguous 0..n range.
function gpuList(samples: MetricSample[]): GpuSample[] {
  for (let i = samples.length - 1; i >= 0; i--) if (samples[i].gpus.length) return samples[i].gpus;
  return [];
}

function gpuPick(s: MetricSample, index: number, field: "util" | "memPct"): number | null {
  const g = s.gpus.find((x) => x.index === index);
  return g ? g[field] : null;
}

// ---------- small helpers ----------

// Wall-clock that re-renders once a second while `active`; frozen otherwise so
// finished / pending jobs don't tick needlessly.
function useNow(intervalMs: number | null): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (intervalMs == null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

// Slurm job states that never change again. Anything else (PENDING,
// CONFIGURING, RUNNING, COMPLETING, SUSPENDED, REQUEUED, …) keeps polling.
const FINAL_STATES = [
  "COMPLETED",
  "CANCELLED",
  "FAILED",
  "TIMEOUT",
  "OUT_OF_MEMORY",
  "NODE_FAIL",
  "BOOT_FAIL",
  "DEADLINE",
  "PREEMPTED",
  "SPECIAL_EXIT",
];
function isFinalState(state: string): boolean {
  return FINAL_STATES.some((s) => state.startsWith(s));
}

// The first value that actually carries data. scontrol fills unset fields with
// the literal "(null)" / "N/A", which are truthy and would otherwise win a plain
// `a || b` — so a pending job (AllocTRES="(null)") would never reach its
// ReqTRES. Returns "" when none are usable.
function meaningful(...candidates: (string | undefined)[]): string {
  for (const c of candidates) {
    const v = (c ?? "").trim();
    if (v && v !== "(null)" && v !== "N/A") return v;
  }
  return "";
}

// "1:0" → "1" (non-zero exit), "0:9" → "signal 9"; null for a clean exit.
function exitStatus(raw: string | undefined): string | null {
  const m = /^(\d+):(\d+)$/.exec((raw ?? "").trim());
  if (!m) return null;
  if (m[1] !== "0") return m[1];
  if (m[2] !== "0") return `signal ${m[2]}`;
  return null;
}

// scontrol reports an array task's base id in JobId and the task separately;
// show it the way squeue (and our job lists) do: "6644_33".
function displayJobId(fields: Record<string, string>, fallback: string): string {
  const base = meaningful(fields.ArrayJobId);
  const task = meaningful(fields.ArrayTaskId);
  if (base && task) return `${base}_${task}`;
  return fields.JobId || fallback;
}

// scontrol reports UserId as "username(uid)"; show just the username.
function userName(userId: string | undefined): string {
  if (!userId) return "—";
  return userId.replace(/\(\d+\)\s*$/, "").trim() || userId;
}

// Integer with thousands separators: 23412 → "23,412".
function fmtInt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function toInt(v: string | undefined): number | null {
  const n = Number((v ?? "").trim());
  return v && Number.isFinite(n) ? n : null;
}

// Job names and usernames go into markdown tables; neutralise the characters
// that would break a cell or start formatting.
function escapeMd(s: string): string {
  return s.replace(/([|*_`[\]\\])/g, "\\$1");
}
