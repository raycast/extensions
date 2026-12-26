import { Action, ActionPanel, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { DEFAULT_APP, findApp } from "./myday";

// tagged so the site can tell a click on a card from one on the store page
const GET_MYDAY = "https://trymyday.com/download?utm_source=raycast&utm_medium=widget";

/** The card's actions: open MyDay (or get it), copy, refresh. */
export function CardActions(props: { missing: boolean; copy?: string; onRefresh: () => void }) {
  const { data: app } = usePromise(() => findApp().catch(() => undefined), []);
  return (
    <ActionPanel>
      {props.missing ? (
        <Action.OpenInBrowser title="Get MyDay" icon={Icon.Download} url={GET_MYDAY} />
      ) : (
        <Action.Open title="Open MyDay" target={app ?? DEFAULT_APP} icon={Icon.AppWindow} />
      )}
      {props.copy ? <Action.CopyToClipboard title="Copy Summary" content={props.copy} /> : null}
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={props.onRefresh} />
    </ActionPanel>
  );
}
