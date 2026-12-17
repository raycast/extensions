import { Detail } from "@raycast/api";
import { renderConversation } from "../lib/format";
import type { ChatHandlerProps, Conversation } from "../types";
import { ChatActions } from "./ChatActions";

interface ConversationDetailProps extends ChatHandlerProps {
  conversation: Conversation;
  isSending: boolean;
}

export function ConversationDetail({
  conversation,
  isSending,
  onSend,
  onCancel,
  onRegenerate,
  onNewConversation,
  onDeleteConversation,
  onToggleView,
  onRetestConnections,
  onTestCurrentModel,
}: ConversationDetailProps) {
  return (
    <Detail
      markdown={renderConversation(conversation)}
      navigationTitle="Single Chat"
      actions={
        <ChatActions
          conversation={conversation}
          searchText=""
          isSending={isSending}
          sendMode="form"
          onSend={onSend}
          onCancel={onCancel}
          onRegenerate={onRegenerate}
          onNewConversation={onNewConversation}
          onDeleteConversation={onDeleteConversation}
          onToggleView={onToggleView}
          onRetestConnections={onRetestConnections}
          onTestCurrentModel={onTestCurrentModel}
        />
      }
    />
  );
}
