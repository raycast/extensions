export type FinishBehavior = "auto_paste" | "review_first";
export type CleanupStyle = "smart" | "agent_prompt" | "verbatim";

export interface SessionConfig {
  apiKey: string;
  finishBehavior: FinishBehavior;
  cleanupStyle: CleanupStyle;
  languageCode: string;
  customVocabulary: string[];
  keepInClipboard: boolean;
  appendTrailingSpace: boolean;
  pasteDeeplink?: string;
}

export interface LaunchPasteContext {
  text?: string;
  cleanForClipboard?: string;
  keepInClipboard?: boolean;
}

export interface IPCCommand {
  cmd: "ping" | "status" | "toggle" | "start" | "stop" | "cancel" | "reset_position" | "demo" | "quit";
  performPasteInHelper?: boolean;
  config?: SessionConfig;
  demoText?: string;
}

export interface IPCResult {
  ok: boolean;
  action: string;
  state: string;
  cleanText?: string;
  rawText?: string;
  durationMs?: number;
  finishBehavior?: FinishBehavior;
  keepInClipboard?: boolean;
  error?: string;
  pid?: number;
}

export interface IPCClientHello {
  clientNonce: string;
}

export interface IPCServerHello {
  serverNonce: string;
  serverProof: string;
}

export interface IPCAuthenticatedRequest {
  payload: string;
  clientProof: string;
}

export interface IPCAuthenticatedResponse {
  payload: string;
  serverProof: string;
}

export interface DictationHistoryItem {
  id: string;
  createdAt: string;
  durationMs: number;
  cleanText: string;
  rawText: string;
  cleanupStyle: string;
  languageCode: string;
  wordCount: number;
}
