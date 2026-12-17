import { display, label, readPath } from "./forms";
import { literal, plainText } from "./review";
import type { Values } from "./types";

export function sendingStatus(domain: Values): {
  title: string;
  status: string;
} {
  const status = display(readPath(domain, "capabilities.sending.status"));
  return {
    status,
    title:
      status === "verified"
        ? "Ready to Send"
        : status === "warning"
          ? "Sending: DNS Warning"
          : status
            ? `Sending: ${label(status)}`
            : "Sending Status Unavailable",
  };
}

export function domainDashboardUrl(domain: Values, fallbackWorkspaceId?: unknown): string {
  const ws = display(domain.workspace_id).trim() || display(fallbackWorkspaceId).trim();
  if (!ws) return "https://bird.com/dashboard";
  const base = `https://bird.com/dashboard/w/${encodeURIComponent(ws)}/email/domains`;
  const id = display(domain.id).trim();
  return id ? `${base}/${encodeURIComponent(id)}` : base;
}

export function domainMarkdown(domain: Values): string {
  const summary = sendingStatus(domain);
  const sections = [`# ${plainText(domain.domain)}`, `## ${summary.title}`];
  if (summary.status === "warning")
    sections.push(
      "Sending still works during the DNS grace period. Fix the records marked Warning before the grace period ends.",
    );
  else if (summary.status === "temporary_failure")
    sections.push("The DNS lookup failed temporarily. Check again before changing your records.");
  else if (summary.status !== "verified") sections.push("Open DNS Records to check the records required for sending.");
  const capabilities = (domain.capabilities ?? {}) as Values;
  for (const [name, value] of Object.entries(capabilities)) {
    if (!value || typeof value !== "object") continue;
    const capability = value as Values;
    if (capability.reason) sections.push(`**${label(name)}:** ${plainText(label(display(capability.reason)))}`);
    if (capability.pending)
      sections.push(
        `**${label(name)}:** A configuration change is waiting for DNS verification. Check the records marked Pending change.`,
      );
  }
  return sections.join("\n\n");
}

export function dnsRecordMarkdown(record: Values): string {
  const sections = [
    `# ${plainText(label(display(record.purpose)))}`,
    `**${plainText(record.type)}** · ${plainText(record.host)}`,
    `## Name / Host\n\n${literal(record.name)}`,
    `## Value\n\n${literal(record.value)}`,
  ];
  if (record.error) sections.push(`## DNS Check\n\n${plainText(record.error)}`);
  if (record.state === "deprecated")
    sections.push(
      record.safe_to_remove === true
        ? "This previous record can now be removed from your DNS."
        : "Keep this previous record in DNS. Existing messages or tracking links can still depend on it.",
    );
  else if (record.state === "pending") sections.push("This record belongs to a pending configuration change.");
  if (record.purpose === "inbound_mx")
    sections.push(
      "Receiving email is configured in the Bird dashboard. Publishing MX records changes where incoming mail is delivered. These records are not required for sending.",
    );
  else if (record.optional) sections.push("Optional: publish this record when you want to use this capability.");
  return sections.join("\n\n");
}
