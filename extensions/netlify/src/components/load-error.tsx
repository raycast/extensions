import { Action, ActionPanel, Icon, List } from '@raycast/api';

import { describeApiError } from '../utils/errors';

export function LoadErrorView({
  error,
  what,
  onRetry,
}: {
  error: Error;
  what: string;
  onRetry: () => void;
}) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={`Couldn't Load ${what}`}
      description={describeApiError(error).message}
      actions={
        <ActionPanel>
          <Action icon={Icon.ArrowClockwise} title="Retry" onAction={onRetry} />
        </ActionPanel>
      }
    />
  );
}
