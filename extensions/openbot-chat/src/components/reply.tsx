import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { renderReply } from "../lib/markdown";
import { openInOpenBot } from "../lib/open-target";
import type { Delivery } from "../lib/types";

export function Reply(props: { agentName: string; text: string; delivery: Delivery }) {
  return (
    <Detail
      navigationTitle={`Reply from ${props.agentName}`}
      markdown={renderReply(props.agentName, props.text, props.delivery)}
      actions={
        <ActionPanel>
          <Action title="Open in OpenBot" icon={Icon.Window} onAction={() => void openInOpenBot()} />
        </ActionPanel>
      }
    />
  );
}
