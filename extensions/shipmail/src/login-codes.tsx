import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactElement } from "react";

import { AccountActions } from "./components/account-actions";
import { ListEmptyView } from "./components/list-empty-view";
import { LoadingView } from "./components/loading-view";
import { fetchFailure } from "./lib/errors";
import { SessionGate } from "./components/session-gate";
import { copyLoginCode, LOGIN_CODE_WINDOW_MINUTES, recentLoginCodes } from "./lib/login-codes";
import type { ViewSession } from "./lib/session";

function LoginCodes(props: { readonly session: ViewSession }): ReactElement {
  const { data, isLoading, error, revalidate } = usePromise(recentLoginCodes, [props.session], {
    onError: fetchFailure(() => revalidate()),
  });
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter by sender or mailbox">
      {isLoading ? (
        <LoadingView title="Looking for login codes…" />
      ) : (
        <ListEmptyView
          error={error}
          title={error ? "Could not load login codes" : "No login codes"}
          description={error?.message ?? `No sign-in code arrived in the last ${LOGIN_CODE_WINDOW_MINUTES} minutes.`}
          permission="mail_read"
          command="login-codes"
          session={props.session}
          onRetry={revalidate}
        />
      )}
      {(data ?? []).map((code) => (
        <List.Item
          key={code.messageId}
          icon={Icon.Key}
          title={code.sender}
          subtitle={code.mailboxEmail}
          accessories={[{ date: new Date(code.receivedAt) }]}
          actions={
            <ActionPanel>
              <Action title="Copy Login Code" icon={Icon.CopyClipboard} onAction={() => copyLoginCode(code)} />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <AccountActions command="login-codes" session={props.session} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default function Command(): ReactElement {
  return <SessionGate command="login-codes">{(session) => <LoginCodes session={session} />}</SessionGate>;
}
