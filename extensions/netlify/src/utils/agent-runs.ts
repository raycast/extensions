import { Color, Icon } from '@raycast/api';

import type {
  AgentRun,
  AgentRunSession,
  AgentRunState,
  DeployState,
} from './interfaces';
import { deployPhase } from './deploy-state';
import { formatDuration, shortAge } from './format';

export type RunGroup = 'waiting' | 'active' | 'recent';

export type RunStateInfo = {
  label: string;
  icon: Icon;
  color: Color;
  rank: number;
  group: RunGroup;
};

const STATES = new Map<string, RunStateInfo>(
  Object.entries({
    await_input: {
      label: 'Waiting for you',
      icon: Icon.QuestionMarkCircle,
      color: Color.Orange,
      rank: 0,
      group: 'waiting',
    },
    running: {
      label: 'Running',
      icon: Icon.CircleProgress50,
      color: Color.Blue,
      rank: 1,
      group: 'active',
    },
    new: {
      label: 'New',
      icon: Icon.Circle,
      color: Color.Blue,
      rank: 1,
      group: 'active',
    },
    error: {
      label: 'Failed',
      icon: Icon.XMarkCircle,
      color: Color.Red,
      rank: 2,
      group: 'recent',
    },
    interrupted: {
      label: 'Interrupted',
      icon: Icon.ExclamationMark,
      color: Color.Yellow,
      rank: 2,
      group: 'recent',
    },
    done: {
      label: 'Done',
      icon: Icon.CheckCircle,
      color: Color.Green,
      rank: 3,
      group: 'recent',
    },
    cancelled: {
      label: 'Cancelled',
      icon: Icon.MinusCircle,
      color: Color.SecondaryText,
      rank: 3,
      group: 'recent',
    },
    archived: {
      label: 'Archived',
      icon: Icon.Box,
      color: Color.SecondaryText,
      rank: 3,
      group: 'recent',
    },
  } satisfies Record<AgentRunState, RunStateInfo>),
);

const OTHER: RunStateInfo = {
  label: 'Other',
  icon: Icon.QuestionMark,
  color: Color.SecondaryText,
  rank: 3,
  group: 'recent',
};

export function runState(state: string | undefined): RunStateInfo {
  return STATES.get(state ?? '') ?? OTHER;
}

/** New, running and waiting runs hold one of the team's active-run slots. */
export const isActive = (state: RunStateInfo) => state.group !== 'recent';

/** Netlify answers a stop with 202 and stops the run in the background, so a run still active after a stop request reads as stopping. */
export function afterStopRequest(state: RunStateInfo): RunStateInfo {
  return isActive(state)
    ? {
        ...state,
        label: 'Stopping',
        icon: Icon.MinusCircle,
        color: Color.SecondaryText,
      }
    : state;
}

const lastActive = (run: AgentRun) =>
  Date.parse(run.updated_at ?? run.created_at ?? '') || 0;

export function sortRuns(runs: AgentRun[]): AgentRun[] {
  return [...runs].sort(
    (a, b) =>
      runState(a.state).rank - runState(b.state).rank ||
      lastActive(b) - lastActive(a),
  );
}

const SECTION_TITLES: Record<RunGroup, string> = {
  waiting: 'Waiting for You',
  active: 'Active',
  recent: 'Recent',
};

export function runSections(
  runs: AgentRun[],
): { title: string; runs: AgentRun[] }[] {
  const sorted = sortRuns(runs);
  return (['waiting', 'active', 'recent'] as const)
    .map((group) => ({
      title: SECTION_TITLES[group],
      runs: sorted.filter((run) => runState(run.state).group === group),
    }))
    .filter((section) => section.runs.length > 0);
}

const byCreated = (a: AgentRunSession, b: AgentRunSession) =>
  (Date.parse(a.created_at ?? '') || 0) - (Date.parse(b.created_at ?? '') || 0);

export function latestSession(
  sessions: AgentRunSession[],
): AgentRunSession | undefined {
  return [...sessions].sort(byCreated).at(-1);
}

export function runTitle(
  run: AgentRun,
  sessions: AgentRunSession[] = [],
): string {
  const prompt = [...sessions].sort(byCreated)[0]?.prompt;
  const firstLine = prompt
    ?.split('\n')
    .find((line) => line.trim())
    ?.trim();
  return run.title?.trim() || firstLine || 'Untitled run';
}

export function runCredits(sessions: AgentRunSession[]): number | undefined {
  const costs = sessions
    .map((session) => session.usage?.total_credits_cost)
    .filter(
      (cost): cost is number =>
        typeof cost === 'number' && Number.isFinite(cost),
    );
  return costs.length ? costs.reduce((sum, cost) => sum + cost, 0) : undefined;
}

export function prLabel(run: AgentRun): string | undefined {
  if (!run.pr_url) return undefined;
  return run.pr_state ? `PR ${run.pr_state}` : 'PR';
}

export function sessionDuration(
  session: AgentRunSession,
  now = Date.now(),
): string | undefined {
  const start = Date.parse(session.created_at ?? '');
  if (!start) return undefined;
  const end = session.done_at ? Date.parse(session.done_at) : now;
  return end >= start ? formatDuration((end - start) / 1000) : undefined;
}

export function runAge(run: AgentRun, now = Date.now()): string {
  const date = run.updated_at ?? run.created_at;
  return date ? shortAge(date, now) : '';
}

export function previewStatus(run: AgentRun): string {
  if (run.preview_state === 'ready') return 'Ready';
  return run.preview_state &&
    deployPhase({ state: run.preview_state as DeployState }).phase === 'failed'
    ? 'Failed'
    : 'Not ready yet';
}

const DIFF_LIMIT = 20_000;

function fenceFor(body: string): string {
  const longestBacktickRun = Math.max(
    0,
    ...(body.match(/`+/g) ?? []).map((run) => run.length),
  );
  return '`'.repeat(Math.max(3, longestBacktickRun + 1));
}

export function diffMarkdown(diff: string | null): string {
  if (!diff?.trim()) return 'This run has no changes.';
  const cut = diff.length > DIFF_LIMIT;
  const end = cut ? diff.lastIndexOf('\n', DIFF_LIMIT) : diff.length;
  const body = diff.slice(0, end > 0 ? end : DIFF_LIMIT);
  const fence = fenceFor(body);
  const note = cut
    ? `Showing the first ${body.length.toLocaleString('en-US')} of ${diff.length.toLocaleString('en-US')} characters. Copy Diff copies all of it.\n\n`
    : '';
  return `${note}${fence}diff\n${body}\n${fence}`;
}

export function runSummary(
  run: AgentRun,
  sessions: AgentRunSession[],
  now = Date.now(),
) {
  const age = runAge(run, now);
  return {
    id: run.id,
    title: runTitle(run, sessions),
    state: runState(run.state).label,
    age: age ? (age === 'now' ? 'just now' : `${age} ago`) : null,
    branch: run.branch ?? null,
    resultBranch: run.result_branch ?? null,
    prUrl: run.pr_url ?? null,
    prState: run.pr_url ? (run.pr_state ?? null) : null,
    previewUrl: run.latest_session_deploy_url ?? null,
    credits: runCredits(sessions) ?? null,
    currentTask: run.current_task ?? null,
  };
}
