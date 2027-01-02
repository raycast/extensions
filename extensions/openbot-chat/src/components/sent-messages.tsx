import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import type { OpenBotClient } from "../lib/client";
import { loadSentMessages, refreshOpenDeliveries } from "../lib/history";
import { renderSentMessages } from "../lib/markdown";
import { openInOpenBot } from "../lib/open-target";
import { raycastHistoryStore } from "../lib/runtime";
import { isTerminalDeliveryStatus, type SentMessage } from "../lib/types";

const MAX_DELIVERY_POLLS = 30;
const DELIVERY_POLL_MS = 2000;

async function loadVisibleSentMessages(agentId: string, client: OpenBotClient): Promise<SentMessage[]> {
  const store = raycastHistoryStore();
  const all = await loadSentMessages(store);
  const visible = agentId ? all.filter((message) => message.agentId === agentId) : all;
  return refreshOpenDeliveries(store, visible, (message) => client.delivery(message.agentId, message.deliveryId));
}

export function SentMessages(props: { agentId?: string; client: OpenBotClient }) {
  const sent = usePromise(loadVisibleSentMessages, [props.agentId ?? "", props.client]);
  const pollsAfterFirst = useRef(0);

  useEffect(() => {
    pollsAfterFirst.current = 0;
  }, [props.agentId]);

  useEffect(() => {
    const messages = sent.data;
    if (!messages) return;
    if (messages.every((message) => isTerminalDeliveryStatus(message.status))) return;
    if (pollsAfterFirst.current >= MAX_DELIVERY_POLLS - 1) return;

    const timer = setTimeout(() => {
      pollsAfterFirst.current += 1;
      void sent.revalidate();
    }, DELIVERY_POLL_MS);
    return () => clearTimeout(timer);
  }, [sent.data, sent.revalidate]);

  return (
    <Detail
      isLoading={sent.isLoading && sent.data === undefined}
      navigationTitle="Sent Messages"
      markdown={sent.data ? renderSentMessages(sent.data) : "Loading sent messages…"}
      actions={
        <ActionPanel>
          <Action title="Refresh Deliveries" icon={Icon.ArrowClockwise} onAction={() => void sent.revalidate()} />
          <Action title="Open in OpenBot" icon={Icon.Window} onAction={() => void openInOpenBot()} />
        </ActionPanel>
      }
    />
  );
}
