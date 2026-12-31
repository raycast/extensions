import { Icon, List } from "@raycast/api";
import { memo } from "react";
import { getConversationTitle, renderConversation } from "../lib/format";
import type { ChatHandlerProps, Conversation, ModelRef } from "../types";
import { ChatActions } from "./ChatActions";
import { ModelDropdown } from "./ModelDropdown";

export interface ConversationListProps extends ChatHandlerProps {
  conversations: Conversation[];
  models: ModelRef[];
  connectionResults: Record<string, boolean>;
  modelKey: string | null;
  selectedId: string;
  searchText: string;
  isSending: boolean;
  isLoading: boolean;
  onSearchTextChange: (value: string) => void;
  onSelectionChange: (id: string) => void;
  onModelChange: (value: string) => void;
}

interface ConversationItemProps {
  conversation: Conversation;
  searchText: string;
  isSending: boolean;
  onSend: ConversationListProps["onSend"];
  onCancel: ConversationListProps["onCancel"];
  onRegenerate: ConversationListProps["onRegenerate"];
  onNewConversation: ConversationListProps["onNewConversation"];
  onDeleteConversation: ConversationListProps["onDeleteConversation"];
  onToggleView: ConversationListProps["onToggleView"];
  onRetestConnections: ConversationListProps["onRetestConnections"];
  onTestCurrentModel: ConversationListProps["onTestCurrentModel"];
  onModelsChanged: ConversationListProps["onModelsChanged"];
}

// Memoized so streaming updates to one conversation don't recompute markdown
// for every other conversation in the list.
const ConversationItem = memo(function ConversationItem({
  conversation,
  searchText,
  isSending,
  onSend,
  onCancel,
  onRegenerate,
  onNewConversation,
  onDeleteConversation,
  onToggleView,
  onRetestConnections,
  onTestCurrentModel,
  onModelsChanged,
}: ConversationItemProps) {
  return (
    <List.Item
      id={conversation.id}
      title={getConversationTitle(conversation)}
      accessories={[{ date: new Date(conversation.updatedAt), tooltip: "Last updated" }]}
      detail={<List.Item.Detail markdown={renderConversation(conversation)} />}
      actions={
        <ChatActions
          conversation={conversation}
          searchText={searchText}
          isSending={isSending}
          sendMode="search"
          onSend={onSend}
          onCancel={onCancel}
          onRegenerate={onRegenerate}
          onNewConversation={onNewConversation}
          onDeleteConversation={onDeleteConversation}
          onToggleView={onToggleView}
          onRetestConnections={onRetestConnections}
          onTestCurrentModel={onTestCurrentModel}
          onModelsChanged={onModelsChanged}
        />
      }
    />
  );
});

export function ConversationList({
  conversations,
  models,
  connectionResults,
  modelKey,
  selectedId,
  searchText,
  isSending,
  isLoading,
  onSearchTextChange,
  onSelectionChange,
  onModelChange,
  onSend,
  onCancel,
  onRegenerate,
  onNewConversation,
  onDeleteConversation,
  onToggleView,
  onRetestConnections,
  onTestCurrentModel,
  onModelsChanged,
}: ConversationListProps) {
  return (
    <List
      isShowingDetail
      isLoading={isLoading}
      filtering={false}
      searchBarPlaceholder="type question · ↑↓ choose · ↵ send"
      searchText={searchText}
      onSearchTextChange={onSearchTextChange}
      searchBarAccessory={
        <ModelDropdown models={models} value={modelKey} onChange={onModelChange} testResults={connectionResults} />
      }
      selectedItemId={selectedId}
      onSelectionChange={(id) => {
        if (id) {
          onSelectionChange(id);
        }
      }}
    >
      {conversations.map((conversation) => (
        <ConversationItem
          key={conversation.id}
          conversation={conversation}
          searchText={searchText}
          isSending={isSending && conversation.id === selectedId}
          onSend={onSend}
          onCancel={onCancel}
          onRegenerate={onRegenerate}
          onNewConversation={onNewConversation}
          onDeleteConversation={onDeleteConversation}
          onToggleView={onToggleView}
          onRetestConnections={onRetestConnections}
          onTestCurrentModel={onTestCurrentModel}
          onModelsChanged={onModelsChanged}
        />
      ))}
      <List.EmptyView
        title="No conversations yet"
        description="Type a question to get started"
        icon={Icon.SpeechBubble}
      />
    </List>
  );
}
