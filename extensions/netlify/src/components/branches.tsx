import { Action, ActionPanel, Icon, List } from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';

import api from '../utils/api';
import { Site } from '../utils/interfaces';
import { LoadErrorView } from './load-error';

export default function BranchListView({
  site,
  root = false,
}: {
  site: Site;
  root?: boolean;
}) {
  const {
    data: branches = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise((id: string) => api.getDeployedBranches(id), [site.id], {
    onError: () => {},
  });

  return (
    <List
      isLoading={isLoading}
      navigationTitle={root ? undefined : `${site.name} / Branches`}
      searchBarPlaceholder="Filter deployed branches..."
    >
      {error ? (
        <LoadErrorView error={error} what="Branches" onRetry={revalidate} />
      ) : (
        <List.EmptyView
          title="No deployed branches"
          description="Branch deploys will show up here once Netlify builds them."
        />
      )}
      {branches.map((branch) => (
        <List.Item
          key={branch.id}
          icon={Icon.Tree}
          title={{ value: branch.name, tooltip: branch.ssl_url }}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={branch.ssl_url} />
              <Action.CopyToClipboard
                content={branch.ssl_url}
                title="Copy URL"
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
