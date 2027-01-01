import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  confirmAlert,
  useNavigation,
} from '@raycast/api';
import { FormValidation, useForm, usePromise } from '@raycast/utils';
import { useState } from 'react';

import api from '../utils/api';
import { formatDate } from '../utils/format';
import { runWithToast } from '../utils/helpers';
import { BuildHook } from '../utils/interfaces';
import { LoadErrorView } from './load-error';

interface Props {
  siteId: string;
  siteName: string;
  root?: boolean;
}

export default function BuildHooksView({
  siteId,
  siteName,
  root = false,
}: Props) {
  const {
    data: hooks = [],
    isLoading,
    error,
    revalidate,
  } = usePromise((id: string) => api.getBuildHooks(id), [siteId], {
    onError: () => {},
  });

  async function triggerHook(hook: BuildHook) {
    await runWithToast(
      'Triggering build hook',
      'Build started',
      () => api.triggerBuildHook(hook.url),
      { message: hook.title, successMessage: hook.branch },
    );
  }

  async function confirmAndDeleteHook(hook: BuildHook) {
    if (
      !(await confirmAlert({
        icon: { source: Icon.Trash, tintColor: Color.Red },
        title: `Delete ${hook.title}?`,
        message:
          'Anything that posts to this hook URL will stop starting builds.',
        primaryAction: {
          title: 'Delete',
          style: Alert.ActionStyle.Destructive,
        },
      }))
    ) {
      return;
    }
    const deleted = await runWithToast(
      'Deleting build hook',
      'Deleted build hook',
      () => api.deleteBuildHook(siteId, hook.id),
      { message: hook.title },
    );
    if (deleted) revalidate();
  }

  const createAction = (
    <Action.Push
      title="Create Build Hook"
      icon={Icon.Plus}
      shortcut={{ modifiers: ['cmd', 'shift'], key: 'n' }}
      target={<CreateBuildHookForm siteId={siteId} onCreated={revalidate} />}
    />
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={root ? undefined : `${siteName} / Hooks`}
      searchBarPlaceholder="Filter build hooks..."
    >
      {error ? (
        <LoadErrorView error={error} what="Build Hooks" onRetry={revalidate} />
      ) : (
        <List.EmptyView
          title="No build hooks"
          description="Create a build hook to start builds from other services."
          actions={<ActionPanel>{createAction}</ActionPanel>}
        />
      )}
      {hooks.map((hook) => (
        <List.Item
          key={hook.id}
          icon={Icon.Link}
          title={hook.title}
          subtitle={hook.branch}
          accessories={[
            {
              date: new Date(hook.created_at),
              tooltip: `Created ${formatDate(hook.created_at)}`,
            },
          ]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="Copy Hook URL"
                content={hook.url}
              />
              {createAction}
              <ActionPanel.Section>
                <Action
                  title="Trigger Build Hook"
                  icon={Icon.Hammer}
                  onAction={() => triggerHook(hook)}
                />
                <Action
                  title="Delete Build Hook"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => confirmAndDeleteHook(hook)}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

interface BuildHookFormValues {
  title: string;
  branch: string;
}

function CreateBuildHookForm({
  siteId,
  onCreated,
}: {
  siteId: string;
  onCreated: () => void;
}) {
  const { pop } = useNavigation();
  const [isLoading, setIsLoading] = useState(false);

  const { handleSubmit, itemProps } = useForm<BuildHookFormValues>({
    async onSubmit(values) {
      if (isLoading) return;
      setIsLoading(true);
      const created = await runWithToast(
        'Creating build hook',
        'Created build hook',
        () => api.createBuildHook(siteId, values),
        { message: values.title },
      );
      setIsLoading(false);
      if (created) {
        onCreated();
        pop();
      }
    },
    initialValues: { branch: 'main' },
    validation: {
      title: FormValidation.Required,
      branch: FormValidation.Required,
    },
  });

  return (
    <Form
      navigationTitle="New Build Hook"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Build Hook"
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Title"
        placeholder="CMS publish"
        {...itemProps.title}
      />
      <Form.TextField
        title="Branch"
        placeholder="main"
        info="The branch to build when the hook is triggered"
        {...itemProps.branch}
      />
    </Form>
  );
}
