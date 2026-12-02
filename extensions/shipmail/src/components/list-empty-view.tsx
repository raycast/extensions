import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import type { ReactElement } from "react";

import {
  ADD_PERMISSION_TITLE,
  connectionsUrl,
  isPermissionError,
  permissionEmptyView,
  type PermissionId,
} from "../lib/permission";
import type { Session } from "../lib/session";

export function ListEmptyView(props: {
  readonly title: string;
  readonly description: string;
  readonly error: Error | undefined;
  readonly permission: PermissionId;
  readonly session: Session;
  readonly onRetry: () => void;
}): ReactElement {
  const { error } = props;
  if (!isPermissionError(error)) return <List.EmptyView title={props.title} description={props.description} />;
  const copy = permissionEmptyView(props.permission);
  return (
    <List.EmptyView
      title={copy.title}
      description={copy.description}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title={ADD_PERMISSION_TITLE}
            icon={Icon.Lock}
            url={connectionsUrl(props.session.organization.id)}
          />
          <Action
            title="Try Again"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={props.onRetry}
          />
          <Action.CopyToClipboard title="Copy Error Details" content={error.message} />
        </ActionPanel>
      }
    />
  );
}
