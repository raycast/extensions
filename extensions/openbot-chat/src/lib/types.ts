export const DELIVERY_STATUSES = [
  "queued",
  "starting",
  "running",
  "completed",
  "failed",
  "interrupted",
  "cancelled",
] as const;

export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export type Routine = {
  id: string;
  name: string;
  active: boolean;
};

export type Agent = {
  id: string;
  name: string;
  routines: Routine[];
};

export type Delivery = {
  id: string;
  status: DeliveryStatus;
  error: string | null;
  answer: string | null;
};

export type MessageDelivery = {
  id: string;
  recipientAgentId: string;
  status: string;
  position: number | null;
};

export type MessageReceipt = {
  messageId: string;
  deliveries: MessageDelivery[];
};

export type PendingQuestion = {
  id: string;
  header: string | null;
  question: string;
  detail: string | null;
  options: { label: string; description: string | null }[] | null;
};

export type PendingPrompt = {
  requestId: string;
  requiresOpenBot: boolean;
  questions: PendingQuestion[];
};

export type PendingApproval = {
  requestId: string;
  kind: string | null;
  command: string | null;
  cwd: string | null;
  reason: string | null;
};

export type PendingBrowserTakeover = {
  requestId: string;
  requiresOpenBot: boolean;
};

export type PendingSnapshot = {
  prompts: PendingPrompt[];
  approvals: PendingApproval[];
  browserTakeovers: PendingBrowserTakeover[];
};

export type SentMessage = {
  agentId: string;
  agentName: string;
  deliveryId: string;
  text: string;
  sentAt: string;
  answer?: string | null;
  error?: string | null;
  status: DeliveryStatus;
};

export type AutomationIssue = "not-installed" | "automation-unavailable" | "unsafe-url";

export type HttpIssue =
  | "unauthorized"
  | "forbidden"
  | "not-found"
  | "payload-too-large"
  | "rate-limited"
  | "connection-failed"
  | "invalid-response"
  | "route-not-allowed";

export type OpenBotIssue = AutomationIssue | HttpIssue;

export type UserIssue = OpenBotIssue | "no-authorized-agent" | "agent-not-found" | "empty-message";

export type Result<T> = { ok: true; value: T } | { ok: false; issue: OpenBotIssue };

export type AutomationReadResult = { ok: true; baseUrl: string; token: string } | { ok: false; issue: AutomationIssue };

export function isDeliveryStatus(status: string): status is DeliveryStatus {
  return (DELIVERY_STATUSES as readonly string[]).includes(status);
}

export function isTerminalDeliveryStatus(status: DeliveryStatus): boolean {
  return status === "completed" || status === "failed" || status === "interrupted" || status === "cancelled";
}
