import type { VaultItemDetail, VaultItemSummary, VaultItemType } from "./types";

const FIXED_MASK = "••••••••";

const TYPE_LABELS: Record<VaultItemType, string> = {
  password: "Password",
  note: "Secure Note",
  card: "Credit Card",
  identity: "Personal Info",
  passkey: "Passkey",
  document: "Document",
  api_credential: "API Credential",
  server: "Server",
  database: "Database",
  ssh_key: "SSH Key",
  unknown: "Item",
};

export function maskSecret(value: string): string {
  return value.length > 0 ? FIXED_MASK : "";
}

export function getItemTypeLabel(type: VaultItemType): string {
  return TYPE_LABELS[type] ?? "Item";
}

export function extractDomain(url?: string): string | undefined {
  if (!url?.trim()) {
    return undefined;
  }
  const trimmed = url.trim();
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const hostname = new URL(withProtocol).hostname;
    return hostname.replace(/^www\./i, "") || undefined;
  } catch {
    return undefined;
  }
}

export function formatItemSubtitle(item: VaultItemSummary): string {
  if (item.username?.trim()) {
    return item.username.trim();
  }
  return extractDomain(item.url) ?? "";
}

export function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*{}[\]()#+\-.!<>|~])/g, "\\$1");
}

export function toSafeCodeBlock(text: string): string {
  const runs = text.match(/`+/g);
  const longest = runs ? Math.max(...runs.map((r) => r.length)) : 0;
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${text}\n${fence}`;
}

export function renderItemDetailMarkdown(item: VaultItemDetail, revealSecrets: boolean): string {
  const lines: string[] = [`# ${escapeMarkdown(item.title)}`];
  const noteField = item.fields.find((f) => f.key === "note");
  const privateKeyField = item.fields.find((f) => f.key === "private_key");

  if (noteField) {
    lines.push("");
    lines.push("## Note");
    if (noteField.secret && !revealSecrets) {
      lines.push(FIXED_MASK);
    } else {
      lines.push(toSafeCodeBlock(noteField.value));
    }
  }

  if (privateKeyField) {
    lines.push("");
    lines.push("## Private Key");
    if (!revealSecrets) {
      lines.push(FIXED_MASK);
    } else {
      lines.push(toSafeCodeBlock(privateKeyField.value));
    }
  }

  return lines.join("\n");
}
