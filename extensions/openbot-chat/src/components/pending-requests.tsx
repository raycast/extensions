import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { describeIssue } from "../lib/messages";
import { renderPending } from "../lib/markdown";
import { openInOpenBot } from "../lib/open-target";
import type { OpenBotClient } from "../lib/client";
import type { Agent } from "../lib/types";

export function PendingRequests(props: { agent: Agent; client: OpenBotClient }) {
  const [markdown, setMarkdown] = useState("Loading pending requests…");

  const load = useCallback(async () => {
    const result = await props.client.pending(props.agent.id);
    if (!result.ok) {
      const copy = describeIssue(result.issue);
      setMarkdown(copy.markdown);
      return;
    }
    setMarkdown(renderPending(props.agent.name, result.value));
  }, [props.agent, props.client]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Detail
      isLoading={markdown === "Loading pending requests…"}
      navigationTitle="Pending Requests"
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action title="Open in OpenBot" icon={Icon.Window} onAction={() => void openInOpenBot()} />
          <Action title="Reload Pending Requests" icon={Icon.ArrowClockwise} onAction={() => void load()} />
        </ActionPanel>
      }
    />
  );
}
