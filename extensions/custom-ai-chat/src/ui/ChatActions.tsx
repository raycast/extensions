import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { findLastTurn } from "../lib/conversation";
import type { ChatHandlerProps, Conversation } from "../types";
import { ModelManager } from "./ModelManager";
import { SendMessageForm } from "./SendMessageForm";

interface ChatActionsProps extends ChatHandlerProps {
  conversation: Conversation;
  searchText: string;
  isSending: boolean;
  sendMode: "search" | "form";
}

export function ChatActions({
  conversation,
  searchText,
  isSending,
  sendMode,
  onSend,
  onCancel,
  onRegenerate,
  onNewConversation,
  onDeleteConversation,
  onToggleView,
  onRetestConnections,
  onTestCurrentModel,
  onModelsChanged,
}: ChatActionsProps) {
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {isSending ? (
          <>
            {/* First action is Enter's primary action in List views. Keep it a no-op
                so a stray second Enter can't cancel an in-flight generation. */}
            <Action title="Generating…" icon={Icon.ArrowRight} onAction={() => undefined} />
            <Action
              title="Stop Generation"
              icon={Icon.Stop}
              shortcut={{ modifiers: ["ctrl"], key: "c" }}
              onAction={() => void onCancel()}
            />
          </>
        ) : sendMode === "form" ? (
          <Action.Push
            title="Send Message"
            icon={Icon.ArrowRight}
            target={<SendMessageForm conversation={conversation} onSend={onSend} />}
          />
        ) : (
          <Action title="Send Message" icon={Icon.ArrowRight} onAction={() => void onSend(conversation, searchText)} />
        )}
        {findLastTurn(conversation.messages) && (
          <Action
            title="Regenerate Response"
            icon={Icon.ArrowClockwise}
            onAction={() => void onRegenerate(conversation)}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="New Conversation"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => void onNewConversation()}
        />
        <Action
          title="Delete Conversation"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => void onDeleteConversation(conversation)}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Toggle View"
          icon={Icon.Switch}
          shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
          onAction={onToggleView}
        />
        <Action
          title="Test Connection"
          icon={Icon.Globe}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => void onTestCurrentModel()}
        />
        <Action
          title="Test All Connections"
          icon={Icon.Globe}
          shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
          onAction={() => void onRetestConnections()}
        />
        <Action.Push
          title="Manage Models"
          icon={Icon.Gear}
          target={<ModelManager fromAskAI onModelsChanged={onModelsChanged} navigationTitle="Manage Models" />}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
