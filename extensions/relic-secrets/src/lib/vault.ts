export interface VaultItem {
  id: string;
  name: string;
  kind: string;
  updatedAt: number;
  linkCount: number;
  expiresAt: string | null;
  certificateUnreadable: boolean;
}

export interface VaultInput {
  kind: string;
  name: string;
  fields: Record<string, string>;
}

export const KIND_LABELS: Record<string, string> = {
  api: "API Key",
  login: "Login",
  database: "Database",
  ssh: "SSH Key",
  certificate: "Certificate",
  file: "File",
  note: "Note",
  secret: "Secret",
};

const FIELD_LABELS: Record<string, string> = {
  key_id: "Key ID",
  url: "URL",
  expires_at: "Expiry",
};

export function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind;
}

export function fieldLabel(field: string): string {
  const words = field.replaceAll("_", " ");
  return FIELD_LABELS[field] ?? words.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const DAY_MS = 86_400_000;
/** The same window as `relic vault health`. */
const DUE_SOON_DAYS = 30;

export interface ExpiryNotice {
  text: string;
  urgent: boolean;
}

/** Only items that need attention get a notice. */
export function expiryNotice(
  item: Pick<VaultItem, "expiresAt" | "certificateUnreadable">,
  now: number = Date.now(),
): ExpiryNotice | null {
  if (item.expiresAt) {
    const remaining = Date.parse(item.expiresAt) - now;
    if (remaining <= 0) return { text: "Expired", urgent: true };
    if (remaining <= DUE_SOON_DAYS * DAY_MS) {
      const days = Math.floor(remaining / DAY_MS);
      return { text: days === 0 ? "Expires within a day" : `Expires in ${days}d`, urgent: false };
    }
  }
  return item.certificateUnreadable ? { text: "Unreadable", urgent: false } : null;
}

export type NewItemKind = "api" | "login" | "secret" | "note";

export interface NewItemValues {
  kind: NewItemKind;
  name: string;
  username: string;
  value: string;
  url: string;
  expiresAt: Date | null;
}

export function toVaultInput(values: NewItemValues): VaultInput {
  const { kind, value } = values;
  const fields: Record<string, string> =
    kind === "login"
      ? { username: values.username.trim(), password: value }
      : kind === "note"
        ? { body: value }
        : { value };
  const url = values.url.trim();
  if (url && (kind === "login" || kind === "api")) fields.url = url;
  if (values.expiresAt && kind !== "note") fields.expires_at = values.expiresAt.toISOString();
  return { kind, name: values.name.trim(), fields };
}
