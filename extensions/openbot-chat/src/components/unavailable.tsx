import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { describeIssue } from "../lib/messages";
import { openInOpenBot, openReadme } from "../lib/open-target";
import type { UserIssue } from "../lib/types";

export function Unavailable(props: { issue: UserIssue; onReload: () => void }) {
  const copy = describeIssue(props.issue);

  return (
    <Detail
      markdown={copy.markdown}
      actions={
        <ActionPanel>
          {copy.readmeAction ? (
            <Action title="Open README" icon={Icon.Document} onAction={() => void openReadme()} />
          ) : null}
          {props.issue !== "not-installed" ? (
            <Action title="Open in OpenBot" icon={Icon.Window} onAction={() => void openInOpenBot()} />
          ) : null}
          <Action
            title="Reload Agents"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={props.onReload}
          />
        </ActionPanel>
      }
    />
  );
}
