import { Color, Icon } from "@raycast/api";
import type { Provider } from "./harnesses";

export type Status = keyof typeof statuses;
export interface Session {
  id: string;
  sessionId: string;
  provider: Provider;
  title: string;
  cwd: string;
  status: Status;
  reason: string;
  updatedAt: number;
  lastWorkAt?: number;
  evidence: string;
  summary: string;
  openUrl?: string;
  origin?: "linear-workbench" | "linear-code";
  originUrl?: string;
  linearSessionId?: string;
  sourceApp?: string;
  parentId?: string;
  workers?: Session[];
  latestResponse?: string;
  links?: string[];
  changedFiles?: string[];
  parentTitle?: string;
  parentSessionId?: string;
  attentionKind?: "approval" | "question" | "review";
  attentionDetail?: string;
  pendingCount?: number;
  terminalUrl?: string;
  terminalSessionId?: string;
  terminalOrigin?: { host: "iterm" | "terminal" | "cursor" | "vscode" };
}

export const statuses = {
  attention: { title: "Needs You", color: Color.Orange, icon: Icon.Bell },
  error: { title: "Error", color: Color.Red, icon: Icon.ExclamationMark },
  working: { title: "Working", color: Color.Blue, icon: Icon.CircleProgress50 },
  completed: { title: "Ready", color: Color.Green, icon: Icon.CheckCircle },
  unknown: {
    title: "Check Status",
    color: Color.SecondaryText,
    icon: Icon.QuestionMarkCircle,
  },
  idle: { title: "Idle", color: Color.SecondaryText, icon: Icon.Pause },
} satisfies Record<string, { title: string; color: Color; icon: Icon }>;
export const statusOrder = Object.keys(statuses) as Status[];
export function statusIcon(status: Status) {
  return { source: statuses[status].icon, tintColor: statuses[status].color };
}

export function sessionPreview(item: Session) {
  if (item.status !== "attention") return item.summary || item.title;
  if (!item.attentionDetail || !item.attentionKind) return item.reason;
  const action = { approval: "Approve", question: "Answer", review: "Review" }[
    item.attentionKind
  ];
  return `${action}: ${item.attentionDetail}`;
}

export function age(timestamp: number) {
  const seconds = Math.max(0, Math.floor(Date.now() / 1000 - timestamp));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ago`;
}
