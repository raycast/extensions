import type { BuildStatus, Deploy, DeployContext, Site } from './interfaces';
import { DeployPhase, deployPhase } from './deploy-state';
import { shortAge, shortDate } from './format';

const PHASE_LABEL: Record<DeployPhase['phase'], string> = {
  queued: 'Queued',
  building: 'Building',
  ready: 'Ready',
  failed: 'Failed',
  cancelled: 'Cancelled',
  deleted: 'Deleted',
  unknown: 'Unknown state',
};

const CONTEXT_NAME: Record<DeployContext, string> = {
  production: 'production',
  'deploy-preview': 'deploy preview',
  'branch-deploy': 'branch deploy',
};

export type DeployRow = {
  siteId: string;
  title: string;
  phase?: DeployPhase['phase'];
  age: string;
  locked: boolean;
  tooltip: string;
};

export function deployRow(
  site: Site,
  deploy: Deploy | undefined,
  now = Date.now(),
): DeployRow {
  const locked = !!site.published_deploy?.locked;
  if (!deploy) {
    return {
      siteId: site.id,
      title: site.name,
      age: '',
      locked,
      tooltip: `${site.name}: No deploys yet`,
    };
  }
  const { phase } = deployPhase(deploy);
  const finishedAt =
    phase === 'queued' || phase === 'building'
      ? undefined
      : deployFinishedAt(deploy);
  const age = shortAge(finishedAt ?? deploy.created_at, now);
  const facts = [
    PHASE_LABEL[phase],
    deploy.branch,
    CONTEXT_NAME[deploy.context] ?? deploy.context,
    `${finishedAt ? 'finished' : 'started'} ${age === 'now' ? 'just now' : `${age} ago`}`,
    locked && 'publishing locked',
  ];
  return {
    siteId: site.id,
    title: site.name,
    phase,
    age,
    locked,
    tooltip: `${site.name}: ${facts.filter(Boolean).join(' · ')}`,
  };
}

/** Netlify has no finish timestamp; `deploy_time` is the build's length in seconds, counted from `created_at`. */
export function deployFinishedAt(
  deploy: Pick<Deploy, 'created_at' | 'deploy_time'>,
): number | undefined {
  const start = Date.parse(deploy.created_at);
  return typeof deploy.deploy_time === 'number' && Number.isFinite(start)
    ? start + deploy.deploy_time * 1000
    : undefined;
}

export function productionStatus(
  site: Site,
  { stale = false, now = Date.now() } = {},
): { title: string; subtitle: string } {
  const deploy = site.published_deploy;
  const flags = [deploy?.locked && 'Locked', stale && 'Out of date'];
  const subtitle = [...flags, site.name].filter(Boolean).join(' · ');
  if (!deploy?.published_at) return { title: 'Not Published', subtitle };
  const age = shortAge(deploy.published_at, now);
  return {
    title: age === 'now' ? 'Published just now' : `Published ${age} ago`,
    subtitle,
  };
}

export const READY_PREVIEWS = 3;

function newestPerReview(deploys: Deploy[]): Deploy[] {
  const newest = new Map<number, Deploy>();
  for (const deploy of deploys) {
    if (deploy.context !== 'deploy-preview' || deploy.review_id == null) {
      continue;
    }
    const seen = newest.get(deploy.review_id);
    if (!seen || Date.parse(deploy.created_at) > Date.parse(seen.created_at)) {
      newest.set(deploy.review_id, deploy);
    }
  }
  return [...newest.values()];
}

export function readyPreviews(deploys: Deploy[]): Deploy[] {
  return newestPerReview(deploys)
    .filter((deploy) => deploy.state === 'ready' && !!deploy.deploy_ssl_url)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, READY_PREVIEWS);
}

export type GaugeColor = 'green' | 'orange' | 'red';

export type MinutesGauge = {
  used: number;
  included: number;
  fraction: number;
  reading: string;
  color: GaugeColor;
};

export function minutesGauge(status: BuildStatus): MinutesGauge | null {
  const { current, included_minutes, included_minutes_with_packs } =
    status.minutes;
  const raw = included_minutes_with_packs ?? included_minutes;
  const included = raw === null || raw === '' ? NaN : Number(raw);
  if (!Number.isFinite(included) || included <= 0) return null;
  if (typeof current !== 'number' || !Number.isFinite(current)) return null;
  const fraction = Math.min(Math.max(current / included, 0), 1);
  return {
    used: current,
    included,
    fraction,
    reading: `${Math.round((current / included) * 100)}%`,
    color: fraction >= 0.9 ? 'red' : fraction >= 0.75 ? 'orange' : 'green',
  };
}

export const DEPLOY_TIME_RANGES = { '7d': 7, '30d': 30 } as const;
export type DeployTimeRange = keyof typeof DEPLOY_TIME_RANGES;

export type DeployTimePoint = { time: number; value: number };

export type DeployTimeSeries = {
  points: DeployTimePoint[];
  median: number | null;
  start: number;
  span: string;
};

export function deployTimeSeries(
  deploys: Deploy[],
  rangeDays: number,
  { now = Date.now(), hasMore = false } = {},
): DeployTimeSeries {
  const rangeStart = now - rangeDays * 24 * 60 * 60 * 1000;
  const oldest = Math.min(...deploys.map((d) => Date.parse(d.created_at)));
  const cut = hasMore && oldest > rangeStart;
  const start = cut ? oldest : rangeStart;
  const points = deploys
    .flatMap(({ state, created_at, deploy_time }) =>
      state === 'ready' &&
      typeof deploy_time === 'number' &&
      Number.isFinite(deploy_time)
        ? [{ time: Date.parse(created_at), value: deploy_time }]
        : [],
    )
    .filter((point) => point.time >= start && point.time <= now)
    .sort((a, b) => a.time - b.time);
  return {
    points,
    median: median(points.map((point) => point.value)),
    start,
    span: cut ? `since ${shortDate(start)}` : `in the last ${rangeDays} days`,
  };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
