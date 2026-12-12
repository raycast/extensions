import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  confirmAlert,
} from '@raycast/api';
import { usePromise } from '@raycast/utils';
import { useState } from 'react';

import api from '../utils/api';
import { OpenOnNetlify } from '../components/actions';
import EnvForm from './env-form';
import { EnvVar } from '../utils/interfaces';
import { getEnvUrl, runWithToast } from '../utils/helpers';
import { LoadErrorView } from './load-error';

interface Props {
  accountId: string;
  siteId: string;
  siteName: string;
}

export default function EnvListView({
  accountId,
  siteId,
  siteName,
  root = false,
}: Props & { root?: boolean }) {
  const [query, setQuery] = useState<string>('');
  const [context, setContext] = useState<string>('');

  const {
    data: envs = [],
    isLoading,
    error,
    revalidate,
  } = usePromise(
    async (siteId: string) => await api.getEnvVars(siteId),
    [siteId],
    { onError: () => {} },
  );

  const ContextDropdown = (
    <List.Dropdown
      onChange={setContext}
      storeValue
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

  const site: EnvSite = { accountId, siteId, siteName, revalidate };

  const filteredEnvs = envs.filter((env) => {
    const conditions = [];
    if (query) {
      const keywords = [env.key || ''];
      conditions.push(
        keywords.some((keyword) =>
          keyword.toLowerCase().includes(query.toLowerCase()),
        ),
      );
    }
    if (context) {
      conditions.push(env.values.some((value) => value.context === context));
    }
    return conditions.every((condition) => !!condition);
  });

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={filteredEnvs.length > 0}
      navigationTitle={root ? undefined : `${siteName} / Variables`}
      onSearchTextChange={setQuery}
      searchText={query}
      searchBarAccessory={ContextDropdown}
      searchBarPlaceholder="Filter environment variables..."
    >
      {error ? (
        <LoadErrorView
          error={error}
          what="Environment Variables"
          onRetry={revalidate}
        />
      ) : (
        filteredEnvs.length === 0 && (
          <List.EmptyView
            title="No environment variables found"
            description="Try changing your filters."
            actions={
              <ActionPanel>
                <AddEnvAction site={site} />
              </ActionPanel>
            }
          />
        )
      )}
      <List.Section title="Environment variables">
        {filteredEnvs.map((env) => (
          <List.Item
            key={env.key}
            icon={env.is_secret ? Icon.Lock : Icon.LockUnlocked}
            title={{ value: env.key, tooltip: env.key }}
            detail={<EnvMetadata env={env} />}
            actions={<EnvActions env={env} site={site} />}
          />
        ))}
      </List.Section>
    </List>
  );
}

const EnvMetadata = ({ env }: { env: EnvVar }) => {
  const cell = (text?: string) =>
    (text ?? '_Hidden_')
      .replace(/\\/g, '\\\\')
      .replace(/\|/g, '\\|')
      .replace(/\n/g, ' ');
  const markdown =
    env.values.length === 0
      ? '_No values set_'
      : [
          '| Value | Context |',
          '|-------|---------|',
          ...env.values.map(
            (value) =>
              `| ${cell(value.value)} | ${cell(value.context_parameter ? `${value.context}: ${value.context_parameter}` : value.context)} |`,
          ),
        ].join('\n');
  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title="Scopes">
            {env.scopes.map((scope) => (
              <List.Item.Detail.Metadata.TagList.Item
                key={scope}
                text={scope}
              />
            ))}
          </List.Item.Detail.Metadata.TagList>
        </List.Item.Detail.Metadata>
      }
    />
  );
};

interface EnvSite extends Props {
  revalidate: () => void;
}

const AddEnvAction = ({ site }: { site: EnvSite }) => (
  <Action.Push
    title="Add Variable"
    icon={Icon.Plus}
    shortcut={{ modifiers: ['cmd', 'shift'], key: 'n' }}
    target={<EnvForm {...site} onSaved={site.revalidate} />}
  />
);

async function confirmAndDeleteEnv(env: EnvVar, site: EnvSite) {
  if (
    !(await confirmAlert({
      icon: { source: Icon.Trash, tintColor: Color.Red },
      title: `Delete ${env.key}?`,
      message: `This removes the variable and all its values from ${site.siteName}.`,
      primaryAction: {
        title: 'Delete',
        style: Alert.ActionStyle.Destructive,
      },
    }))
  ) {
    return;
  }
  const deleted = await runWithToast(
    'Deleting variable',
    'Deleted variable',
    () => api.deleteEnvVar(site.accountId, site.siteId, env.key),
    { message: env.key },
  );
  if (deleted) site.revalidate();
}

const EnvActions = ({ env, site }: { env: EnvVar; site: EnvSite }) => (
  <ActionPanel>
    {/* Secret values come back masked, so copying one would copy the mask. */}
    {!env.is_secret && typeof env.values[0]?.value === 'string' && (
      <Action.CopyToClipboard
        title="Copy First Value"
        content={env.values[0].value}
      />
    )}
    <OpenOnNetlify
      url={getEnvUrl(site.siteName, env.key)}
      shortcut={Keyboard.Shortcut.Common.New}
    />
    <ActionPanel.Section>
      {!env.is_secret && env.values.every((v) => v.value !== undefined) && (
        <Action.Push
          title="Edit Variable"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<EnvForm {...site} env={env} onSaved={site.revalidate} />}
        />
      )}
      <AddEnvAction site={site} />
      <Action
        title="Delete Variable"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        shortcut={Keyboard.Shortcut.Common.Remove}
        onAction={() => confirmAndDeleteEnv(env, site)}
      />
    </ActionPanel.Section>
  </ActionPanel>
);
