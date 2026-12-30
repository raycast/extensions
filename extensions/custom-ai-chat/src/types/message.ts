export type Role = "user" | "assistant";

export type MessageStatus =
  "Sending" | "Generating" | "Done" | "No Content" | "Request Error" | "Cancelled" | "Interrupted";

export interface Message {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
  tokens?: number;
  modelName?: string;
  status?: MessageStatus;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}
