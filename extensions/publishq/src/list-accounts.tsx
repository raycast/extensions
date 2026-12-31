import type PublishQ from "@publishq/sdk";
import type { Account } from "@publishq/sdk";
import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { ApiKeyRequired } from "./components/api-key-required";
import { launchCreatePost } from "./components/launch-create-post";
import { ListLoadError } from "./components/load-error";
import { ClientProps, withApiKey } from "./components/with-api-key";
import { ALL_WORKSPACES, WorkspaceListDropdown } from "./components/workspace-dropdown";
import { ACCOUNTS_URL, PublishQApiError, unwrap } from "./lib/api";
import { accountDisplayName, platformLabel, PLATFORMS } from "./lib/posts";
import { accountMetricText, labelFromKey } from "./lib/stats";
import { accountAvatar, platformIcon } from "./lib/ui";
import type { CreatePostLaunchContext } from "./create-post";

function AccountDetail({ client, account }: { client: PublishQ; account: Account }) {
  const { data, isLoading } = useCachedPromise(
    async (id: string) => unwrap(client.accounts.getAnalytics(id)),
    [account.id],
    { failureToastOptions: { title: "Could not load account stats" } },
  );
  const metrics = (data?.metrics ?? []).filter((metric) => metric.value !== null);

  return (
    <List.Item.Detail
      isLoading={isLoading}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label
            title={platformLabel(account.platform)}
            text={accountDisplayName(account)}
            icon={platformIcon(account.platform)}
          />
          <List.Item.Detail.Metadata.Label title="Username" text={account.platformUsername} />
          {metrics.length > 0 && (
            <>
              <List.Item.Detail.Metadata.Separator />
              {metrics.map((metric) => (
                <List.Item.Detail.Metadata.Label
                  key={metric.metric}
                  title={labelFromKey(metric.label)}
                  text={accountMetricText(metric)}
                />
              ))}
              <List.Item.Detail.Metadata.Label title="Change" text="Over the last 30 days" />
            </>
          )}
          {data?.lastSyncedAt && (
            <List.Item.Detail.Metadata.Label
              title="Synced"
              text={new Date(data.lastSyncedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
            />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function ListAccounts({ client }: ClientProps) {
  const [workspaceId, setWorkspaceId] = useState(ALL_WORKSPACES);
  const {
    data: accounts = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    async (workspace: string) =>
      (await unwrap(client.accounts.list(workspace ? { workspaceId: workspace } : undefined))).accounts,
    [workspaceId],
    { keepPreviousData: true, failureToastOptions: { title: "Could not load your accounts" } },
  );

  if (error instanceof PublishQApiError && error.isAuthError) {
    return <ApiKeyRequired reason={error.message} />;
  }

  const connectAction = (
    <Action.OpenInBrowser title="Connect Accounts in PublishQ" icon={Icon.Plus} url={ACCOUNTS_URL} />
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={accounts.length > 0}
      searchBarPlaceholder="Search accounts"
      searchBarAccessory={<WorkspaceListDropdown client={client} onChange={setWorkspaceId} />}
    >
      {error && accounts.length === 0 ? (
        <ListLoadError title="Could not load your accounts" error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Person}
          title="No connected accounts"
          description={
            workspaceId ? "No accounts in this workspace." : "Connect your social accounts in PublishQ first."
          }
          actions={<ActionPanel>{connectAction}</ActionPanel>}
        />
      )}
      {PLATFORMS.map((platform) => {
        const platformAccounts = accounts.filter((account) => account.platform === platform);
        if (platformAccounts.length === 0) return null;
        return (
          <List.Section key={platform} title={platformLabel(platform)}>
            {platformAccounts.map((account) => (
              <List.Item
                key={account.id}
                icon={accountAvatar(account)}
                title={accountDisplayName(account)}
                keywords={[account.platformUsername, platformLabel(account.platform)]}
                detail={<AccountDetail client={client} account={account} />}
                actions={
                  <ActionPanel>
                    <Action
                      title="Create Post"
                      icon={Icon.Plus}
                      onAction={() => launchCreatePost({ accountIds: [account.id] } satisfies CreatePostLaunchContext)}
                    />
                    <Action.CopyToClipboard title="Copy Username" content={account.platformUsername} />
                    <Action.CopyToClipboard title="Copy Account ID" content={account.id} />
                    {connectAction}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}

export default withApiKey(ListAccounts);
