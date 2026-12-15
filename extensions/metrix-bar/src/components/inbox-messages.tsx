import { Action, ActionPanel, Clipboard, Detail, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useState } from "react";

import { useMetrixQuery } from "../hooks/use-metrix-query";
import {
  type ConnectionPreferences,
  fetchInboxMessageDetail,
  fetchInboxMessages,
  type InboxMessage,
  type InboxParsedMessage,
  type InboxSummary,
} from "../lib/metrix";
import {
  formatAddresses,
  formatBytes,
  formatInboxMessageDetailMarkdown,
  formatTimestamp,
  messageSender,
  messageSubject,
} from "../lib/presenters";
import { type DetailLoadState, resolveDetailState, resolveListStatus } from "../lib/view-state";
import { MetrixEmptyView, SettingsActions, showMetrixErrorToast } from "./settings-actions";

const MESSAGE_EMPTY_COPY = {
  loadingTitle: "Loading Messages…",
  emptyTitle: "No Messages Yet",
  emptyDescription: "Messages delivered to this inbox will appear here.",
  noMatchTitle: "No Matching Messages",
  noMatchDescription: "Try another subject or sender.",
  fallbackErrorTitle: "Could Not Load Messages",
  fallbackErrorDescription: "Refresh messages and try again.",
};

function MessageDetailView({
  inbox,
  message,
  preferences,
}: {
  inbox: InboxSummary;
  message: InboxMessage;
  preferences: ConnectionPreferences;
}) {
  const query = useMetrixQuery(fetchInboxMessageDetail, preferences, [inbox.id, message.seq]);
  const detailState = resolveDetailState(query, {
    active: true,
    matches: (item) => item.seq === message.seq,
  });
  const parsed = detailState.status === "ready" || detailState.status === "loading" ? detailState.data : undefined;
  const receivedAt = formatTimestamp(parsed?.received_at ?? message.received_at);
  const copyText = parsed?.parsed.text.trim();

  return (
    <Detail
      isLoading={detailState.status === "loading"}
      navigationTitle={messageSubject(message)}
      markdown={formatInboxMessageDetailMarkdown(message, detailState, {
        includeHeaderOnError: true,
        showLoadingPlaceholder: true,
      })}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Inbox" text={inbox.address} />
          <Detail.Metadata.Label title="From" text={messageSender(message, parsed)} />
          {parsed?.parsed.to.length ? (
            <Detail.Metadata.Label title="To" text={formatAddresses(parsed.parsed.to)} />
          ) : null}
          {receivedAt && <Detail.Metadata.Label title="Received" text={receivedAt} />}
          <Detail.Metadata.Label title="Source" text={message.source} />
          <Detail.Metadata.Label title="Size" text={formatBytes(message.size)} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {copyText && (
            <Action.CopyToClipboard title="Copy Message Text" icon={Icon.CopyClipboard} content={copyText} />
          )}
          <Action.CopyToClipboard title="Copy Subject" icon={Icon.Text} content={messageSubject(message, parsed)} />
          <Action
            title="Refresh Message"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={query.revalidate}
          />
          <SettingsActions />
        </ActionPanel>
      }
    />
  );
}

function MessagePreviewDetail({
  message,
  detailState,
}: {
  message: InboxMessage;
  detailState: DetailLoadState<InboxParsedMessage>;
}) {
  const parsed = detailState.status === "ready" || detailState.status === "loading" ? detailState.data : undefined;
  const receivedAt = formatTimestamp(message.received_at);

  return (
    <List.Item.Detail
      isLoading={detailState.status === "loading"}
      markdown={formatInboxMessageDetailMarkdown(message, detailState)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="From" text={messageSender(message, parsed)} />
          {receivedAt && <List.Item.Detail.Metadata.Label title="Received" text={receivedAt} />}
          <List.Item.Detail.Metadata.Label title="Source" text={message.source} />
          <List.Item.Detail.Metadata.Label title="Size" text={formatBytes(message.size)} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

export function InboxMessagesList({ inbox, preferences }: { inbox: InboxSummary; preferences: ConnectionPreferences }) {
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const state = useMetrixQuery(fetchInboxMessages, preferences, [inbox.id, 50]);
  const { data: messages = [], isLoading, revalidate } = state;

  const detailQuery = useMetrixQuery(fetchInboxMessageDetail, preferences, [inbox.id, selectedSeq ?? 0], {
    execute: selectedSeq !== null,
  });

  async function handleCopyMessageText(message: InboxMessage, cached?: InboxParsedMessage) {
    try {
      const parsedMessage = cached ?? (await fetchInboxMessageDetail(preferences, inbox.id, message.seq));
      const text = parsedMessage.parsed.text.trim();
      if (!text) {
        await showToast({ style: Toast.Style.Failure, title: "Message Body Is Empty" });
        return;
      }
      await Clipboard.copy(text);
      await showToast({ style: Toast.Style.Success, title: "Copied Message Text" });
    } catch (error) {
      await showMetrixErrorToast("Could Not Copy Message Text", error);
    }
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={messages.length > 0}
      navigationTitle={`${inbox.name} Messages`}
      searchBarPlaceholder="Filter messages by subject or sender…"
      onSelectionChange={(id) => {
        const parsed = id ? Number(id) : Number.NaN;
        setSelectedSeq(Number.isFinite(parsed) ? parsed : null);
      }}
    >
      <MetrixEmptyView
        status={resolveListStatus(state, messages.length)}
        copy={MESSAGE_EMPTY_COPY}
        icon={Icon.Envelope}
        actions={
          <ActionPanel>
            <Action
              title="Refresh Messages"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            <Action.CopyToClipboard title="Copy Email Address" icon={Icon.Envelope} content={inbox.address} />
            <SettingsActions />
          </ActionPanel>
        }
      />
      {messages.map((message) => {
        const isSelected = selectedSeq === message.seq;
        const detailState = resolveDetailState(detailQuery, {
          active: isSelected,
          matches: (item) => item.seq === message.seq,
        });
        const parsed =
          detailState.status === "ready" || detailState.status === "loading" ? detailState.data : undefined;
        const copyText = parsed?.parsed.text.trim();
        const subject = messageSubject(message);

        return (
          <List.Item
            key={message.seq}
            id={String(message.seq)}
            title={subject}
            icon={message.source === "webhook" ? Icon.Link : Icon.Envelope}
            keywords={[message.sender, message.source]}
            detail={<MessagePreviewDetail message={message} detailState={detailState} />}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.Push
                    title="Open Message"
                    icon={Icon.Eye}
                    target={<MessageDetailView inbox={inbox} message={message} preferences={preferences} />}
                  />
                  {copyText ? (
                    <Action.CopyToClipboard title="Copy Message Text" icon={Icon.CopyClipboard} content={copyText} />
                  ) : (
                    <Action
                      title="Copy Message Text"
                      icon={Icon.CopyClipboard}
                      onAction={() => handleCopyMessageText(message, parsed)}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy Subject"
                    icon={Icon.Text}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                    content={subject}
                  />
                  {message.sender && (
                    <Action.CopyToClipboard
                      title="Copy Sender"
                      icon={Icon.Person}
                      shortcut={Keyboard.Shortcut.Common.CopyName}
                      content={message.sender}
                    />
                  )}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Refresh Messages"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                  <SettingsActions />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
