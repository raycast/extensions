import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  Keyboard,
  confirmAlert,
} from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import { useState } from 'react';

import api from '../utils/api';
import { OpenRepo } from '../components/actions';
import { displayUrl, getDeployUrl, runWithToast } from '../utils/helpers';
import { getStatusIcon } from '../utils/icons';
import { deployState, isCancelable } from '../utils/deploy-state';
import { Deploy, Site } from '../utils/interfaces';
import {
  describeDeploy,
  lockPublishing,
  unlockPublishing,
} from '../utils/site-actions';
import { formatDate, formatDuration } from '../utils/format';
import { OpenOnNetlify } from './actions';
import { LoadErrorView } from './load-error';

async function cancelDeploy(site: Site, deploy: Deploy) {
  const confirmed = await confirmAlert({
    title: 'Cancel deploy?',
    message: `${site.name}: ${describeDeploy(deploy)}`,
    primaryAction: {
      title: 'Cancel Deploy',
      style: Alert.ActionStyle.Destructive,
    },
    dismissAction: { title: 'Keep Building' },
  });
  if (!confirmed) return;
  await runWithToast('Canceling deploy', 'Canceled deploy', () =>
    api.cancelDeploy(deploy.id),
  );
}

async function publishDeploy(site: Site, deploy: Deploy) {
  const confirmed = await confirmAlert({
    title: 'Publish deploy?',
    message: `${site.name} will serve this deploy in production: ${describeDeploy(deploy)}`,
    primaryAction: {
      title: 'Publish',
      style: Alert.ActionStyle.Destructive,
    },
  });
  if (!confirmed) return;
  await runWithToast('Publishing deploy', 'Published deploy', () =>
    api.restoreDeploy(site.id, deploy.id),
  );
}

const deployUrl = (deploy: Deploy) =>
  deploy.context === 'production'
    ? deploy.links.permalink
    : deploy.deploy_ssl_url;

export default function DeployListView({
  site,
  selectedId,
  root = false,
}: {
  site: Site;
  selectedId?: string;
  root?: boolean;
}) {
  const [query, setQuery] = useState<string>('');
  const [context, setContext] = useState<string>('');
  const { data: liveSite = site, revalidate: revalidateSite } =
    useCachedPromise((id: string) => api.getSite(id), [site.id], {
      initialData: site,
    });
  const publishedId = liveSite.published_deploy?.id;

  const {
    data: recentDeploys = [],
    isLoading,
    error,
    pagination,
    revalidate: revalidateDeploys,
  } = useCachedPromise(
    (siteId: string) =>
      async ({ page }: { page: number }) =>
        api.getDeploys(siteId, page + 1),
    [site.id],
    { onError: () => {} },
  );

  const selectedIsLoaded = recentDeploys.some((d) => d.id === selectedId);
  const { data: selectedDeploy } = useCachedPromise(
    (siteId: string, deployId: string) => api.getDeploy(siteId, deployId),
    [site.id, selectedId ?? ''],
    {
      execute: !!selectedId && !isLoading && !error && !selectedIsLoaded,
      onError: () => {},
    },
  );
  const deploys =
    selectedDeploy && !selectedIsLoaded
      ? [selectedDeploy, ...recentDeploys]
      : recentDeploys;

  function revalidate() {
    revalidateSite();
    revalidateDeploys();
  }

  const ContextDropdown = (
    <List.Dropdown
      onChange={setContext}
      storeValue={!selectedId}
      tooltip="Filter by deploy context"
    >
      <List.Dropdown.Item title="Any deploy context" value="" />
      <List.Dropdown.Section>
        <List.Dropdown.Item title="Production Deploys" value="production" />
        <List.Dropdown.Item title="Deploy Previews" value="deploy-preview" />
        <List.Dropdown.Item title="Branch Deploys" value="branch-deploy" />
      </List.Dropdown.Section>
    </List.Dropdown>
  );

  const filteredDeploys = deploys.filter((deploy) => {
    const conditions = [];
    if (query) {
      const keywords = [
        deploy.title || '',
        deploy.id || '',
        deploy.branch || '',
        deploy.committer || '',
        deploy.error_message || '',
        deploy.state || '',
        deploy.review_id ? `#${deploy.review_id}` : '',
        deploy.commit_ref || '',
      ];
      conditions.push(
        keywords.some((keyword) =>
          keyword.toLowerCase().includes(query.toLowerCase()),
        ),
      );
    }
    if (context) {
      conditions.push(deploy.context === context);
    }
    return conditions.every((condition) => !!condition);
  });

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={filteredDeploys.length > 0}
      navigationTitle={root ? undefined : `${site.name} / Deploys`}
      selectedItemId={selectedId}
      onSearchTextChange={setQuery}
      searchText={query}
      searchBarAccessory={ContextDropdown}
      searchBarPlaceholder="Filter recent deploys..."
      pagination={pagination}
    >
      {error ? (
        <LoadErrorView error={error} what="Deploys" onRetry={revalidate} />
      ) : (
        filteredDeploys.length === 0 && (
          <List.EmptyView
            title="No deploys found"
            description="Try changing your filters."
          />
        )
      )}
      <List.Section title="Recent deploys">
        {filteredDeploys
          .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
          .map((deploy) => (
            <List.Item
              key={deploy.id}
              id={deploy.id}
              icon={getStatusIcon(deploy)}
              title={deploy.title || deploy.commit_ref || deploy.id}
              accessories={[
                ...(deploy.locked
                  ? [
                      {
                        icon: Icon.Lock,
                        tooltip:
                          'Publishing locked: new production deploys will not go live',
                      },
                    ]
                  : []),
                ...(deploy.id === publishedId
                  ? [{ tag: { value: 'Published', color: Color.Green } }]
                  : []),
              ]}
              detail={<DeployMetadata deploy={deploy} />}
              actions={
                <DeployActions
                  site={site}
                  deploy={deploy}
                  isPublished={deploy.id === publishedId}
                  onChange={revalidate}
                />
              }
            />
          ))}
      </List.Section>
    </List>
  );
}

const DeployMetadata = ({ deploy }: { deploy: Deploy }) => (
  <List.Item.Detail
    markdown={[
      deploy.title && `**${deploy.title}**`,
      deploy.error_message && `\`\`\`\n${deploy.error_message}\n\`\`\``,
    ]
      .filter(Boolean)
      .join('\n\n')}
    metadata={
      <List.Item.Detail.Metadata>
        {deploy.state && (
          <>
            <List.Item.Detail.Metadata.TagList title="Deploy state">
              <List.Item.Detail.Metadata.TagList.Item
                text={deployState(deploy).toUpperCase()}
                color={getStatusIcon(deploy).tintColor}
              />
            </List.Item.Detail.Metadata.TagList>
            <List.Item.Detail.Metadata.Separator />
          </>
        )}
        {!deploy.manual_deploy && (
          <>
            {deploy.review_url && (
              <List.Item.Detail.Metadata.Link
                title="Pull request"
                target={deploy.review_url}
                text={`#${deploy.review_id}`}
              />
            )}
            {deploy.committer && (
              <List.Item.Detail.Metadata.Label
                title="Author"
                text={deploy.committer}
              />
            )}
            {deploy.branch && (
              <List.Item.Detail.Metadata.Label
                title="Branch"
                text={deploy.branch}
              />
            )}
            {deploy.commit_url ? (
              <List.Item.Detail.Metadata.Link
                title="Commit"
                target={deploy.commit_url}
                text={deploy.commit_ref?.slice(0, 7) || 'Open'}
              />
            ) : (
              deploy.commit_ref && (
                <List.Item.Detail.Metadata.Label
                  title="Commit"
                  text={deploy.commit_ref.slice(0, 7)}
                />
              )
            )}
            {(deploy.review_url ||
              deploy.commit_url ||
              deploy.committer ||
              deploy.branch ||
              deploy.commit_ref) && <List.Item.Detail.Metadata.Separator />}
          </>
        )}
        {deploy.context && (
          <List.Item.Detail.Metadata.Label
            title="Deploy context"
            text={deploy.context}
          />
        )}
        <List.Item.Detail.Metadata.Link
          title="URL"
          target={deployUrl(deploy)}
          text={displayUrl(deployUrl(deploy))}
        />
        <List.Item.Detail.Metadata.Label
          title="Deployed at"
          text={formatDate(deploy.created_at)}
        />
        {deploy.deploy_time && (
          <List.Item.Detail.Metadata.Label
            title="Build time"
            text={formatDuration(deploy.deploy_time)}
          />
        )}
      </List.Item.Detail.Metadata>
    }
  />
);

function DeployActions({
  site,
  deploy,
  isPublished,
  onChange,
}: {
  site: Site;
  deploy: Deploy;
  isPublished: boolean;
  onChange: () => void;
}) {
  const run = (write: (site: Site, deploy: Deploy) => Promise<void>) => () =>
    write(site, deploy).then(onChange);
  return (
    <ActionPanel>
      <ActionPanel.Section>
        <OpenOnNetlify
          title={
            deploy.state === 'pending_review'
              ? 'Review on Netlify'
              : 'View Deploy Logs'
          }
          url={getDeployUrl(site.name, deploy.id)}
        />
        {deploy.review_url && <OpenRepo url={deploy.review_url} />}
        <Action.OpenInBrowser
          icon={Icon.Globe}
          shortcut={{ key: 'u', modifiers: ['cmd'] }}
          title="Open URL"
          url={deployUrl(deploy)}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {deploy.state === 'ready' &&
          deploy.context === 'production' &&
          !isPublished && (
            <Action
              icon={Icon.Upload}
              shortcut={{ key: 'p', modifiers: ['cmd', 'opt'] }}
              style={Action.Style.Destructive}
              title="Publish Deploy"
              onAction={run(publishDeploy)}
            />
          )}
        {deploy.locked ? (
          <Action
            icon={Icon.LockUnlocked}
            shortcut={{ key: 'l', modifiers: ['cmd', 'shift'] }}
            title="Unlock Publishing"
            onAction={run(unlockPublishing)}
          />
        ) : (
          isPublished && (
            <Action
              icon={Icon.Lock}
              shortcut={{ key: 'l', modifiers: ['cmd', 'shift'] }}
              style={Action.Style.Destructive}
              title="Lock Publishing"
              onAction={run(lockPublishing)}
            />
          )
        )}
        {isCancelable(deploy) && (
          <Action
            icon={Icon.XMarkCircle}
            shortcut={Keyboard.Shortcut.Common.Remove}
            style={Action.Style.Destructive}
            title="Cancel Deploy"
            onAction={run(cancelDeploy)}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          content={deploy.id}
          shortcut={Keyboard.Shortcut.Common.Copy}
          title="Copy Deploy ID"
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
