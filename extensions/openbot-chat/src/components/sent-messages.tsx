import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import type { OpenBotClient } from "../lib/client";
import { loadSentMessages, refreshOpenDeliveries } from "../lib/history";
import { renderSentMessages } from "../lib/markdown";
import { openInOpenBot } from "../lib/open-target";
import { raycastHistoryStore } from "../lib/runtime";
import { sleep } from "../lib/poll-delivery";
import { isTerminalDeliveryStatus } from "../lib/types";

export function SentMessages(props: { agentId?: string; client: OpenBotClient }) {
  const [markdown, setMarkdown] = useState("Loading sent messages…");

  const load = useCallback(async () => {
    const store = raycastHistoryStore();
    const all = await loadSentMessages(store);
    const visible = props.agentId ? all.filter((message) => message.agentId === props.agentId) : all;
    return refreshOpenDeliveries(store, visible, (message) =>
      props.client.delivery(message.agentId, message.deliveryId)
    );
  }, [props.agentId, props.client]);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      for (let attempt = 0; attempt < 30 && !cancelled; attempt += 1) {
        const messages = await load();
        if (cancelled) return;
        setMarkdown(renderSentMessages(messages));
        if (messages.every((message) => isTerminalDeliveryStatus(message.status))) return;
        await sleep(2000);
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [load]);

  return (
    <Detail
      isLoading={markdown === "Loading sent messages…"}
      navigationTitle="Sent Messages"
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Refresh Deliveries"
            icon={Icon.ArrowClockwise}
            onAction={() => void load().then((messages) => setMarkdown(renderSentMessages(messages)))}
          />
          <Action title="Open in OpenBot" icon={Icon.Window} onAction={() => void openInOpenBot()} />
        </ActionPanel>
      }
    />
  );
}
