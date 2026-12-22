import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import type { ReactElement } from "react";

import type { CommandName } from "../lib/config";
import {
  ADD_PERMISSION_TITLE,
  connectionsUrl,
  isPermissionError,
  permissionEmptyView,
  type PermissionId,
} from "../lib/permission";
import type { ViewSession } from "../lib/session";
import { AccountActions } from "./account-actions";

export function ListEmptyView(props: {
  readonly title: string;
  readonly description: string;
  readonly error: Error | undefined;
  readonly permission: PermissionId;
  readonly command: CommandName;
  readonly session: ViewSession;
  readonly onRetry: () => void;
}): ReactElement {
  const { error } = props;
  const permissionError = isPermissionError(error);
  const copy = permissionError
    ? permissionEmptyView(props.permission)
    : { title: props.title, description: props.description };
  return (
    <List.EmptyView
      title={copy.title}
      description={copy.description}
      actions={
        <ActionPanel>
          {permissionError ? (
            <Action.OpenInBrowser
              title={ADD_PERMISSION_TITLE}
              icon={Icon.Lock}
              url={connectionsUrl(props.session.organization.id)}
            />
          ) : null}
          <Action
            title={error ? "Try Again" : "Refresh"}
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={props.onRetry}
          />
          {error ? <Action.CopyToClipboard title="Copy Error Details" content={error.message} /> : null}
          <AccountActions command={props.command} session={props.session} />
        </ActionPanel>
      }
    />
  );
}
