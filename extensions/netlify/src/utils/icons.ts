import { Color, Icon } from '@raycast/api';

import { capitalize } from './helpers';
import { BuildProgress, DeployPhase, deployPhase } from './deploy-state';
import { Deploy, Framework, GitProvider } from './interfaces';

const PHASE_ICON: Record<
  Exclude<DeployPhase['phase'], 'building'>,
  { source: Icon; tintColor: Color }
> = {
  queued: { source: Icon.Circle, tintColor: Color.Yellow },
  ready: { source: Icon.CheckCircle, tintColor: Color.Green },
  failed: { source: Icon.XMarkCircle, tintColor: Color.Red },
  cancelled: { source: Icon.MinusCircle, tintColor: Color.SecondaryText },
  deleted: { source: Icon.CheckCircle, tintColor: Color.Red },
  unknown: { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText },
};

const PROGRESS_ICON: Record<BuildProgress, Icon> = {
  25: Icon.CircleProgress25,
  50: Icon.CircleProgress50,
  75: Icon.CircleProgress75,
  100: Icon.CircleProgress100,
};

export function getStatusIcon(
  deploy: Pick<Deploy, 'state' | 'error_message'>,
): {
  source: Icon;
  tintColor: Color;
} {
  const phase = deployPhase(deploy);
  return phase.phase === 'building'
    ? { source: PROGRESS_ICON[phase.progress], tintColor: Color.Orange }
    : PHASE_ICON[phase.phase];
}

export function getFramework(slug: Framework): {
  name: string;
  slug: Framework;
  source: string;
  tintColor?: Color;
} {
  slug = slug || 'unknown';
  const source = `frameworks/${slug}.svg`;
  const frameworkMap = {
    angular: { name: 'Angular', tintColor: Color.Red },
    astro: { name: 'Astro', tintColor: Color.PrimaryText },
    eleventy: { name: 'Eleventy', tintColor: Color.SecondaryText },
    gatsby: { name: 'Gatsby', tintColor: Color.Purple },
    hugo: { name: 'Hugo', tintColor: Color.Magenta },
    hydrogen: { name: 'Hydrogen' },
    next: { name: 'Next.js', tintColor: Color.PrimaryText },
    nuxt: { name: 'Nuxt.js', tintColor: Color.Green },
    remix: { name: 'Remix', tintColor: Color.PrimaryText },
    solid: { name: 'Solid.js', tintColor: Color.Blue },
    unknown: {
      source: '',
      name: capitalize(slug),
      tintColor: Color.PrimaryText,
    },
  };

  const framework = frameworkMap[slug];
  return {
    slug,
    source,
    ...framework,
  };
}

export function getGitProviderIcon(slug: GitProvider):
  | {
      source: string;
      tintColor?: Color;
    }
  | undefined {
  if (!slug) {
    return;
  }

  const gitProviderMap = {
    azure: { source: 'vcs/azure.svg', tintColor: Color.Blue },
    'azure-devops': { source: 'vcs/azure.svg', tintColor: Color.Blue },
    bitbucket: { source: 'vcs/bitbucket.svg', tintColor: Color.Blue },
    github: { source: 'vcs/github.svg', tintColor: Color.PrimaryText },
    github_enterprise: {
      source: 'vcs/github.svg',
      tintColor: Color.PrimaryText,
    },
    gitlab: { source: 'vcs/gitlab.svg' },
    gitlab_self_hosted: { source: 'vcs/gitlab.svg' },
    unknown: {
      source: '',
      tintColor: Color.PrimaryText,
    },
  };

  return gitProviderMap[slug];
}

export function getIconForAuditLogPayload({
  action,
  log_type,
}: {
  action: string;
  log_type: 'team' | 'site';
}) {
  if (/collaborative deploy preview/i.test(action)) {
    return Icon.SpeechBubbleActive;
  }
  if (/plugin/i.test(action)) {
    return Icon.Plug;
  }
  if (/password/i.test(action) || /protection/i.test(action)) {
    return Icon.Lock;
  }
  if (/env/i.test(action)) {
    return Icon.Key;
  }
  if (/stop/i.test(action) || /start/i.test(action)) {
    return Icon.Power;
  }
  if (/setting/i.test(action)) {
    return Icon.Cog;
  }
  if (/deleted/i.test(action)) {
    return Icon.Trash;
  }
  if (/created/i.test(action)) {
    return Icon.Stars;
  }
  if (log_type === 'team') {
    return Icon.TwoPeople;
  }
  if (log_type === 'site') {
    return Icon.AppWindowList;
  }
  return Icon.Info;
}
