import type { Deploy, DeployState } from './interfaces';

export type BuildProgress = 25 | 50 | 75 | 100;

export type DeployPhase =
  | { phase: 'queued' | 'ready' | 'failed' | 'cancelled' | 'deleted' }
  | { phase: 'building'; progress: BuildProgress }
  | { phase: 'unknown' };

const PHASES: Record<DeployState, DeployPhase> = {
  retrying: { phase: 'queued' },
  new: { phase: 'queued' },
  pending_review: { phase: 'queued' },
  accepted: { phase: 'queued' },
  enqueued: { phase: 'queued' },
  building: { phase: 'building', progress: 25 },
  uploading: { phase: 'building', progress: 50 },
  uploaded: { phase: 'building', progress: 50 },
  preparing: { phase: 'building', progress: 75 },
  prepared: { phase: 'building', progress: 75 },
  processing: { phase: 'building', progress: 100 },
  processed: { phase: 'building', progress: 100 },
  ready: { phase: 'ready' },
  error: { phase: 'failed' },
  rejected: { phase: 'failed' },
  skipped: { phase: 'cancelled' },
  canceled: { phase: 'cancelled' },
  cancelled: { phase: 'cancelled' },
  deleted: { phase: 'deleted' },
};

type DeployFields = Pick<Deploy, 'state' | 'error_message'>;

/** The deploy's state, except that Netlify reports a cancelled build as an error whose message says so. */
export function deployState({ state, error_message }: DeployFields): string {
  return state === 'error' && /cancell?ed/i.test(error_message ?? '')
    ? 'canceled'
    : state;
}

export function deployPhase(deploy: DeployFields): DeployPhase {
  const state = deployState(deploy);
  return Object.hasOwn(PHASES, state)
    ? PHASES[state as DeployState]
    : { phase: 'unknown' };
}

export function isCancelable(deploy: DeployFields): boolean {
  if (deployState(deploy) === 'pending_review') return false;
  const { phase } = deployPhase(deploy);
  return phase === 'queued' || phase === 'building';
}

export function deployStatusText(deploy: DeployFields): string {
  return deployState(deploy).toUpperCase();
}
