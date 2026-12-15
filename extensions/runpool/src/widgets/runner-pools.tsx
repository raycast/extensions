import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRequirements } from "../hooks/useRequirements";
import { configuredRepositories, findWaitingRuns, waitedFor, waitingJobs } from "../lib/github";
import { errorMessage, fraction, getStatus, GitHubCliError, MINIMUM_RUNPOOL, Status } from "../lib/runpool";

/**
 * A widget run has 30 seconds to finish before Raycast fails it. Stop asking
 * well before that, so a slow network ends in a card that says so rather than
 * one that says the widget broke.
 */
const READ_TIMEOUT_MS = 20_000;

/** What one run read. Plain data, because `useCachedPromise` keeps it between runs as JSON. */
interface Snapshot {
  status: Status;
  waiting: {
    /** Jobs nothing has picked up, or null when GitHub could not be asked at all. */
    jobs: number | null;
    /** How many repositories the pools serve, so zero of them is not read as nothing waiting. */
    repositories: number;
    runs: { repository: string; workflow: string; jobs: number; waited?: string }[];
    /** Why the count is missing or partial. */
    problem?: string;
  };
}

/**
 * Read pools locally, then ask GitHub what is waiting for a runner.
 *
 * Pool status uses `--local`, as every other unattended readout here does. The
 * waiting count cannot: only GitHub knows it. That is one request per watched
 * repository plus one per unfinished run, which is why the manifest refreshes
 * this every five minutes rather than every minute like the subtitle.
 */
async function readSnapshot(): Promise<Snapshot> {
  const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
  const status = await getStatus({ local: true, signal });
  const repositories = configuredRepositories(status);
  if (repositories.length === 0) return { status, waiting: { jobs: 0, repositories: 0, runs: [] } };

  const { runs, failures } = await findWaitingRuns(repositories, signal);
  const jobs = runs.reduce((n, run) => n + waitingJobs(run).length, 0);
  const summary = runs.map((run) => ({
    repository: run.repository,
    workflow: run.workflow,
    jobs: waitingJobs(run).length,
    waited: waitedFor(run),
  }));

  const total = repositories.length;
  if (failures.length === 0) return { status, waiting: { jobs, repositories: total, runs: summary } };

  // Counted by repository, because one repository can fail both for its page
  // of runs and for several of its runs' jobs.
  const failed = new Set(failures.map((failure) => failure.repository)).size;
  // Nothing usable came back: a zero here would claim nothing is waiting. When
  // some runs did report waiting jobs, keep them as a partial count instead.
  const unknown = failed === total && runs.length === 0;
  const problem = githubProblem(failures[0].error, failed, total, unknown);
  if (unknown) return { status, waiting: { jobs: null, repositories: total, runs: [], problem } };
  return { status, waiting: { jobs, repositories: total, runs: summary, problem } };
}

function githubProblem(error: unknown, failed: number, total: number, unknown: boolean): string {
  if (error instanceof GitHubCliError) {
    return error.reason === "missing" ? "Install the GitHub CLI to see waiting jobs." : "Sign in with gh auth login.";
  }
  if (unknown) return "Couldn't reach GitHub.";
  return failed === total ? "Couldn't check every run." : `Couldn't check ${failed} of ${total} repositories.`;
}

function openPools() {
  return launchCommand({ name: "pools", type: LaunchType.UserInitiated });
}

function openRecentRuns() {
  return launchCommand({ name: "recent-runs", type: LaunchType.UserInitiated });
}

function waitingTooltip(waiting: Snapshot["waiting"]): string {
  if (waiting.jobs === null) return waiting.problem ?? "Couldn't check GitHub.";
  const lines = waiting.runs
    .slice(0, 5)
    .map(
      (run) =>
        `${run.repository}: ${run.workflow}, ${run.jobs} ${run.jobs === 1 ? "job" : "jobs"}${run.waited ? `, ${run.waited}` : ""}`,
    );
  if (waiting.runs.length > 5) lines.push(`and ${waiting.runs.length - 5} more`);
  if (lines.length === 0) {
    lines.push(
      waiting.repositories === 0 ? "Your pools don't serve any repositories yet." : "Nothing is waiting for a runner.",
    );
  }
  if (waiting.problem) lines.push(waiting.problem);
  return lines.join("\n");
}

/**
 * At-a-glance runner pools in Root Search.
 *
 * Waiting comes first because it is the one number that asks for something:
 * the narrowest card shows only the first stat, and the history view pins the
 * same thing to its top for the same reason. Busy is the menu bar's figure,
 * with paused pools left out of both sides of the fraction.
 *
 * Nothing here changes state. Previews in Manage Widgets run this code, and a
 * widget action is one stray click away, so the actions only open commands.
 */
export default function RunnerPools() {
  const { missing } = useRequirements();
  const { data, isLoading, error } = useCachedPromise(readSnapshot, [], {
    execute: missing === null,
    keepPreviousData: true,
  });

  const actions = (
    <ActionPanel>
      <Action title="Show Runner Pools" icon={Icon.List} onAction={openPools} />
      <Action title="Show Recent Workflow Runs" icon={Icon.Clock} onAction={openRecentRuns} />
    </ActionPanel>
  );

  // A failed refresh keeps the last reading on screen, faded, rather than
  // swapping a card full of numbers for an error.
  const stale = Boolean(error) && data !== undefined;
  const staleNote = stale ? `Couldn't refresh: ${errorMessage(error)}` : undefined;
  const status = missing === null ? data?.status : undefined;

  return (
    <Widget.Stats isLoading={missing === null && isLoading} actions={actions}>
      {emptyState(missing, error, status)}
      {status && status.pools.length > 0 && data && stats(status, data.waiting, stale, staleNote)}
    </Widget.Stats>
  );
}

function emptyState(missing: ReturnType<typeof useRequirements>["missing"], error: unknown, status?: Status) {
  if (missing === "runpool")
    return <Widget.EmptyState title="RunPool Not Installed" subtitle="Press Return to set it up." />;
  if (missing === "runpool-outdated") {
    return <Widget.EmptyState title="Update RunPool" subtitle={`Version ${MINIMUM_RUNPOOL} or later is required.`} />;
  }
  if (error && !status) return <Widget.EmptyState title="Couldn't Read Pools" subtitle={errorMessage(error)} />;
  return <Widget.EmptyState title="No Runner Pools" subtitle="Create one with runpool register." />;
}

function stats(status: Status, waiting: Snapshot["waiting"], stale: boolean, staleNote?: string) {
  const activePools = status.pools.filter((pool) => !pool.paused);
  const pausedPools = status.pools.length - activePools.length;
  const allPaused = status.paused || activePools.length === 0;
  const busy = activePools.reduce((n, p) => n + p.busy, 0);
  const slots = activePools.reduce((n, p) => n + p.count, 0);
  const idle = activePools.reduce((n, p) => n + Math.max(0, p.running - p.busy), 0);
  const withNote = (tooltip: string) => (staleNote ? `${tooltip}\n${staleNote}` : tooltip);

  const items = [
    <Widget.Stats.Item
      key="waiting"
      id="waiting"
      title="Waiting"
      value={waiting.jobs === null ? "?" : String(waiting.jobs)}
      isStale={stale || waiting.jobs === null || Boolean(waiting.problem)}
      tooltip={withNote(waitingTooltip(waiting))}
      actions={
        <ActionPanel>
          <Action title="Show Recent Workflow Runs" icon={Icon.Clock} onAction={openRecentRuns} />
        </ActionPanel>
      }
    />,
  ];

  if (allPaused) {
    items.push(
      <Widget.Stats.Item
        key="paused"
        id="paused"
        title="Pools"
        value="Paused"
        isStale={stale}
        tooltip={withNote(
          status.paused
            ? "Every pool is paused globally and won't wake for queued work until resumed."
            : "Every pool is paused and won't wake for queued work until resumed.",
        )}
        actions={
          <ActionPanel>
            <Action title="Show Runner Pools" icon={Icon.List} onAction={openPools} />
          </ActionPanel>
        }
      />,
    );
    return items;
  }

  items.push(
    <Widget.Stats.Item
      key="busy"
      id="busy"
      title="Busy"
      value={`${busy}/${slots}`}
      fraction={slots > 0 ? busy / slots : 0}
      color={Color.Blue}
      isStale={stale}
      tooltip={withNote(activePools.map((pool) => `${pool.name}: ${fraction(pool)}`).join("\n"))}
      actions={
        <ActionPanel>
          <Action title="Show Runner Pools" icon={Icon.List} onAction={openPools} />
        </ActionPanel>
      }
    />,
    <Widget.Stats.Item
      key="idle"
      id="idle"
      title="Idle"
      value={String(idle)}
      isStale={stale}
      tooltip={withNote("Runners connected with nothing to run.")}
    />,
  );

  if (pausedPools > 0) {
    items.push(
      <Widget.Stats.Item
        key="paused"
        id="paused"
        title="Paused"
        value={String(pausedPools)}
        isStale={stale}
        tooltip={withNote(
          status.pools
            .filter((pool) => pool.paused)
            .map((pool) => pool.name)
            .join("\n"),
        )}
      />,
    );
  }

  return items;
}
