import { Action, ActionPanel, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { findApp } from "./myday";

/** The card's actions: open MyDay (or get it), copy, refresh. */
export function CardActions(props: { missing: boolean; copy?: string; onRefresh: () => void }) {
  const { data: app } = usePromise(() => findApp().catch(() => undefined), []);
  return (
    <ActionPanel>
      {props.missing || !app ? (
        <Action.OpenInBrowser title="Get MyDay" url="https://trymyday.com" />
      ) : (
        <Action.Open title="Open MyDay" target={app} icon={Icon.AppWindow} />
      )}
      {props.copy ? <Action.CopyToClipboard title="Copy Summary" content={props.copy} /> : null}
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={props.onRefresh} />
    </ActionPanel>
  );
}
