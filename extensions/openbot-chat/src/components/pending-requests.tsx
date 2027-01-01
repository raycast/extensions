import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { OpenBotClient } from "../lib/client";
import { renderPending } from "../lib/markdown";
import { describeIssue } from "../lib/messages";
import { openInOpenBot } from "../lib/open-target";
import type { Agent } from "../lib/types";

async function loadPendingMarkdown(agent: Agent, client: OpenBotClient): Promise<string> {
  try {
    const result = await client.pending(agent.id);
    if (!result.ok) return describeIssue(result.issue).markdown;
    return renderPending(agent.name, result.value);
  } catch {
    return describeIssue("invalid-response").markdown;
  }
}

export function PendingRequests(props: { agent: Agent; client: OpenBotClient }) {
  const pending = usePromise(loadPendingMarkdown, [props.agent, props.client]);

  return (
    <Detail
      isLoading={pending.isLoading && pending.data === undefined}
      navigationTitle="Pending Requests"
      markdown={pending.data ?? "Loading pending requests…"}
      actions={
        <ActionPanel>
          <Action title="Open in OpenBot" icon={Icon.Window} onAction={() => void openInOpenBot()} />
          <Action
            title="Reload Pending Requests"
            icon={Icon.ArrowClockwise}
            onAction={() => void pending.revalidate()}
          />
        </ActionPanel>
      }
    />
  );
}
