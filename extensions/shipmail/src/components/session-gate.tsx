import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactElement } from "react";

import type { CommandName } from "../lib/config";
import { errorMessage, OrganizationRequiredError } from "../lib/errors";
import { escapeMarkdown } from "../lib/markdown";
import { openSession, type ViewSession } from "../lib/session";
import { SignOutAction } from "./account-actions";
import { OrganizationForm } from "./organization-form";

export function SessionGate(props: {
  readonly command: CommandName;
  readonly placeholder?: ReactElement;
  readonly children: (session: ViewSession) => ReactElement;
}): ReactElement {
  // The view below shows every failure, so no toast repeats it.
  const { data, error, isLoading, revalidate } = usePromise(openSession, [props.command], { onError: () => undefined });

  if (error instanceof OrganizationRequiredError) {
    return <OrganizationForm command={props.command} organizations={error.organizations} onSelected={revalidate} />;
  }
  if (error) {
    return (
      <Detail
        markdown={`## Shipmail is out of reach\n\n${escapeMarkdown(errorMessage(error))}`}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            <SignOutAction />
          </ActionPanel>
        }
      />
    );
  }
  if (isLoading || !data) return props.placeholder ?? <List isLoading />;
  return props.children({ ...data, reopen: revalidate });
}
