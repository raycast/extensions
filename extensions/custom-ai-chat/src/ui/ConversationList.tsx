import { Icon, List } from "@raycast/api";
import { getPreview, renderConversation } from "../lib/format";
import type { Conversation, ModelRef } from "../types";
import { ChatActions } from "./ChatActions";
import { ModelDropdown } from "./ModelDropdown";

export interface ConversationListProps {
  conversations: Conversation[];
  models: ModelRef[];
  modelKey: string | null;
  selectedId: string;
  searchText: string;
  isSending: boolean;
  isLoading: boolean;
  onSearchTextChange: (value: string) => void;
  onSelectionChange: (id: string) => void;
  onModelChange: (value: string) => void;
  onSend: (conversation: Conversation, prompt: string) => void | Promise<void>;
  onCancel: () => void | Promise<void>;
  onRegenerate: (conversation: Conversation) => void | Promise<void>;
  onNewConversation: () => void | Promise<void>;
  onDeleteConversation: (conversation: Conversation) => void | Promise<void>;
  onAddModel: () => void;
  onEditModel: () => void | Promise<void>;
}

export function ConversationList({
  conversations,
  models,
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
  onAddModel,
  onEditModel,
}: ConversationListProps) {
  return (
    <List
      isShowingDetail
      isLoading={isLoading}
      filtering={false}
      searchBarPlaceholder="type question · ↑↓ choose · ↵ send"
      searchText={searchText}
      onSearchTextChange={onSearchTextChange}
      searchBarAccessory={<ModelDropdown models={models} value={modelKey} onChange={onModelChange} />}
      selectedItemId={selectedId}
      onSelectionChange={(id) => {
        if (id) {
          onSelectionChange(id);
        }
      }}
    >
      {conversations.map((conversation) => (
        <List.Item
          key={conversation.id}
          id={conversation.id}
          icon={Icon.SpeechBubble}
          title={conversation.title}
          subtitle={getPreview(conversation)}
          detail={<List.Item.Detail markdown={renderConversation(conversation)} />}
          actions={
            <ChatActions
              conversation={conversation}
              searchText={searchText}
              isSending={isSending}
              onSend={onSend}
              onCancel={onCancel}
              onRegenerate={onRegenerate}
              onNewConversation={onNewConversation}
              onDeleteConversation={onDeleteConversation}
              onAddModel={onAddModel}
              onEditModel={onEditModel}
            />
          }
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
