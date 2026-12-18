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

export function renderItemDetailMarkdown(item: VaultItemDetail, revealSecrets: boolean): string {
  const lines: string[] = [`# ${item.title}`];
  const noteField = item.fields.find((f) => f.key === "note");
  const privateKeyField = item.fields.find((f) => f.key === "private_key");

  if (noteField) {
    lines.push("");
    lines.push("## Note");
    if (noteField.secret && !revealSecrets) {
      lines.push(FIXED_MASK);
    } else {
      lines.push(noteField.value);
    }
  }

  if (privateKeyField) {
    lines.push("");
    lines.push("## Private Key");
    if (!revealSecrets) {
      lines.push(FIXED_MASK);
    } else {
      lines.push("```");
      lines.push(privateKeyField.value);
      lines.push("```");
    }
  }

  return lines.join("\n");
}
