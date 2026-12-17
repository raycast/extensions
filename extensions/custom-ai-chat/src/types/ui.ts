import type { Conversation } from "./message";

/** Callbacks shared by every chat view (list, detail, and their action panel). */
export interface ChatHandlerProps {
  onSend: (conversation: Conversation, prompt: string) => void | Promise<boolean>;
  onCancel: () => void | Promise<void>;
  onRegenerate: (conversation: Conversation) => void | Promise<void>;
  onNewConversation: () => void | Promise<void>;
  onDeleteConversation: (conversation: Conversation) => void | Promise<void>;
  onToggleView: () => void;
  onRetestConnections: () => Promise<void>;
  onTestCurrentModel: () => Promise<void>;
  onModelsChanged?: () => void;
}
