export type Message = {
  role: "user" | "bot";
  text: string;
  createdAt?: string;
};

export type BotSource = "local" | "manual";

export type Bot = {
  id: string;
  name: string;
  lastMessagePreview?: string;
  unreadCount?: number;
  pinned?: boolean;
  hasWebhook: boolean;
  source: BotSource;
};

export type LocalBot = {
  id: string;
  name: string;
  lastMessagePreview?: string;
  unreadCount?: number;
  pinned?: boolean;
  messages: Message[];
};

export type ManualBot = {
  id: string;
  name: string;
};

export type WebhookTarget = {
  url: string;
  key: string;
};

export type SendMethod = "prompt-link" | "webhook";

export type ExtensionPreferences = {
  defaultSendMethod?: SendMethod | string;
  primaryBotWebhookUrl?: string;
  primaryBotWebhookKey?: string;
  dataFolder?: string;
};
