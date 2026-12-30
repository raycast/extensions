import { Alert, Toast, confirmAlert, showToast } from '@raycast/api';

import api from './api';
import { handleNetworkError, runWithToast } from './helpers';
import { Deploy, Site } from './interfaces';

export const describeDeploy = (deploy: Deploy) =>
  [deploy.title || deploy.commit_ref || deploy.id, deploy.branch]
    .filter(Boolean)
    .join(' · ');

export async function triggerDeploy(
  site: Site,
  { clearCache = false, confirm = false } = {},
) {
  if (
    confirm &&
    !(await confirmAlert({
      title: `Deploy ${site.name}?`,
      message: 'Netlify builds the production branch again.',
      primaryAction: { title: 'Trigger Deploy' },
    }))
  ) {
    return;
  }
  await runWithToast(
    clearCache ? 'Clearing cache and deploying' : 'Triggering deploy',
    'Deploy started',
    () => api.triggerBuild(site.id, { clearCache }),
  );
}

export async function rollBack(site: Site): Promise<boolean> {
  const confirmed = await confirmAlert({
    title: 'Roll back to previous deploy?',
    message: `${site.name} will serve the deploy that was published before the current one.`,
    primaryAction: {
      title: 'Roll Back',
      style: Alert.ActionStyle.Destructive,
    },
  });
  if (!confirmed) return false;
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: 'Rolling back',
  });
  try {
    const before = (await api.getSite(site.id)).published_deploy?.id;
    await api.rollbackSite(site.id);
    // Netlify answers 204 even when there is nothing to roll back to.
    const after = (await api.getSite(site.id)).published_deploy?.id;
    if (after === before) {
      toast.style = Toast.Style.Failure;
      toast.title = 'Live deploy unchanged';
      toast.message = 'There may be no earlier deploy to roll back to.';
      return false;
    }
    toast.style = Toast.Style.Success;
    toast.title = 'Rolled back';
    toast.message = site.name;
    return true;
  } catch (e) {
    handleNetworkError(e);
    return false;
  }
}

/** Locking a deploy that isn't live publishes it first, so it must still be live after the confirm. */
export async function lockPublishing(site: Site, deploy: Deploy) {
  const confirmed = await confirmAlert({
    title: 'Lock publishing?',
    message: `${site.name} keeps serving ${describeDeploy(deploy)}. New production deploys will build but not go live until you unlock publishing.`,
    primaryAction: {
      title: 'Lock Publishing',
      style: Alert.ActionStyle.Destructive,
    },
  });
  if (!confirmed) return;
  let live;
  try {
    live = (await api.getSite(site.id)).published_deploy;
  } catch (e) {
    handleNetworkError(e);
    return;
  }
  if (live?.id !== deploy.id) {
    await showToast({
      style: Toast.Style.Failure,
      title: 'This deploy is no longer live',
      message: 'Locking would publish it again.',
    });
    return;
  }
  await runWithToast('Locking publishing', 'Locked publishing', () =>
    api.lockDeploy(deploy.id),
  );
}

export async function unlockPublishing(site: Site, deploy: Deploy) {
  await runWithToast('Unlocking publishing', 'Unlocked publishing', () =>
    api.unlockDeploy(deploy.id),
  );
}
