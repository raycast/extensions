import { statusLabel } from "./messages";
import { needsYou } from "./parsers";
import type { Delivery, PendingSnapshot, SentMessage } from "./types";

export function escapeMarkdown(value: string): string {
  return value.replace(/[\\`*_{}[\]()#+\-.!|]/g, "\\$&");
}

export function fence(value: string): string {
  const body = value.replaceAll("```", "'''");
  return `\`\`\`\n${body}\n\`\`\``;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function renderSentMessages(messages: SentMessage[]): string {
  if (messages.length === 0) {
    return [
      "# Sent Messages",
      "",
      "No messages sent from Raycast yet.",
      "",
      "Messages you send with Quick Message OpenBot and Chat with OpenBot appear here, with the delivery status and the agent's reply.",
    ].join("\n");
  }

  const groups = new Map<string, SentMessage[]>();
  for (const message of messages) {
    const key = message.agentName || message.agentId;
    const list = groups.get(key);
    if (list) list.push(message);
    else groups.set(key, [message]);
  }

  const lines = [
    "# Sent Messages",
    "",
    "Messages you sent from Raycast. Messages sent inside OpenBot do not appear here.",
    "",
  ];

  for (const [name, group] of groups) {
    lines.push(`## ${escapeMarkdown(name)}`, "");
    for (const message of group) {
      lines.push(
        `**${statusLabel(message.status)}** · ${formatTimestamp(message.sentAt)}`,
        "",
        fence(message.text),
        ""
      );
      if (message.answer) lines.push("**Answer**", "", fence(message.answer), "");
      if (message.error) lines.push("**Error**", "", fence(message.error), "");
    }
  }

  return lines.join("\n");
}

export function renderReply(agentName: string, text: string, delivery: Delivery): string {
  const lines = [
    `# Reply from ${escapeMarkdown(agentName)}`,
    "",
    `**${statusLabel(delivery.status)}**`,
    "",
    fence(text),
    "",
  ];
  if (delivery.answer) lines.push("**Answer**", "", fence(delivery.answer), "");
  else if (delivery.status === "completed") lines.push("The agent finished without an answer.", "");
  if (delivery.error) lines.push("**Error**", "", fence(delivery.error), "");
  return lines.join("\n");
}

export function renderPending(agentName: string, pending: PendingSnapshot): string {
  const name = escapeMarkdown(agentName);
  if (!needsYou(pending)) {
    return `# Pending Requests\n\n${name} has no requests waiting for a person.`;
  }

  const lines = [
    "# Pending Requests",
    "",
    `${name} is waiting for a person. This view is read-only. Answer the request in OpenBot.`,
    "",
  ];

  for (const prompt of pending.prompts) {
    lines.push("## Question", "");
    if (prompt.requiresOpenBot && prompt.questions.length === 0) {
      lines.push("Finish this request in OpenBot.", "");
    }
    for (const question of prompt.questions) {
      if (question.header) lines.push(`**${escapeMarkdown(question.header)}**`, "");
      lines.push(escapeMarkdown(question.question), "");
      if (question.detail) lines.push(escapeMarkdown(question.detail), "");
      if (question.options) {
        for (const option of question.options) {
          const description = option.description ? ` — ${escapeMarkdown(option.description)}` : "";
          lines.push(`- ${escapeMarkdown(option.label)}${description}`);
        }
        lines.push("");
      }
    }
  }

  for (const approval of pending.approvals) {
    lines.push("## Approval", "");
    if (approval.kind) lines.push(`Kind: ${escapeMarkdown(approval.kind)}`, "");
    if (approval.command) lines.push(`Command: ${escapeMarkdown(approval.command)}`, "");
    if (approval.cwd) lines.push(`Working directory: ${escapeMarkdown(approval.cwd)}`, "");
    if (approval.reason) lines.push(escapeMarkdown(approval.reason), "");
    lines.push("Review this approval in OpenBot.", "");
  }

  pending.browserTakeovers.forEach((_takeover, index) => {
    const heading = pending.browserTakeovers.length > 1 ? `## Browser Takeover ${index + 1}` : "## Browser Takeover";
    lines.push(heading, "", "Finish this browser takeover in OpenBot.", "");
  });

  return lines.join("\n");
}
