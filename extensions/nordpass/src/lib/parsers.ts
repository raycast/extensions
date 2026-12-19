import { hasConsentPrompt } from "./cli-runner";
import {
  NordPassCliError,
  type VaultField,
  type VaultItemDetail,
  type VaultItemSummary,
  type VaultItemType,
  type WhoamiStatus,
} from "./types";

const ITEM_TYPE_MAP: Record<string, VaultItemType> = {
  password: "password",
  login: "password",
  note: "note",
  secure_note: "note",
  "secure-note": "note",
  card: "card",
  credit_card: "card",
  "credit-card": "card",
  identity: "identity",
  personal_info: "identity",
  "personal-info": "identity",
  passkey: "passkey",
  document: "document",
  api_credential: "api_credential",
  "api-credential": "api_credential",
  server: "server",
  database: "database",
  ssh_key: "ssh_key",
  "ssh-key": "ssh_key",
};

export function normalizeItemType(raw: unknown): VaultItemType {
  if (typeof raw !== "string") {
    return "unknown";
  }
  return ITEM_TYPE_MAP[raw.trim().toLowerCase()] ?? "unknown";
}

function parseJson(raw: string, context: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new NordPassCliError("COMMAND_FAILED", `Failed to parse ${context} JSON from NordPass CLI.`);
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? value : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function pickString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = asNonEmptyString(record[key]);
    if (val !== undefined) {
      return val;
    }
  }
  return undefined;
}

function pickUrl(record: Record<string, unknown>): string | undefined {
  const direct = pickString(record, ["url", "base_url", "baseUrl", "admin_url", "adminUrl", "website"]);
  if (direct) {
    return direct;
  }
  const urls = record.urls;
  if (Array.isArray(urls) && urls.length > 0) {
    return asNonEmptyString(urls[0]);
  }
  return undefined;
}

function toSummary(record: Record<string, unknown>): VaultItemSummary {
  const id = pickString(record, ["id", "uuid"]) ?? "";
  const title = pickString(record, ["title", "name"]) ?? "Untitled";
  const type = normalizeItemType(record.type ?? record.item_type ?? record.itemType);
  const username = pickString(record, ["username", "email", "login", "cardholder", "full_name", "fullName"]);
  const url = pickUrl(record);
  const folderRaw = record.folder;
  const folder =
    typeof folderRaw === "object" && folderRaw !== null
      ? pickString(folderRaw as Record<string, unknown>, ["name", "title"])
      : pickString(record, ["folder", "folder_name", "folderName"]);

  return {
    id,
    title,
    type,
    username,
    url,
    folder,
    raw: record,
  };
}

export function parseWhoamiOutput(raw: string): WhoamiStatus {
  const parsed = asRecord(parseJson(raw, "whoami"));
  if (!parsed) {
    throw new NordPassCliError("COMMAND_FAILED", "Unexpected whoami output format from NordPass CLI");
  }
  return {
    authenticated: Boolean(parsed.authenticated),
    sessionValid: Boolean(parsed.sessionValid ?? parsed.authenticated),
    email: typeof parsed.email === "string" ? parsed.email : null,
    vaultUnlocked: Boolean(parsed.vaultUnlocked),
    environment: typeof parsed.environment === "string" ? parsed.environment : "production",
  };
}

export function parseItemListOutput(raw: string): VaultItemSummary[] {
  const parsed = parseJson(raw, "item list");
  let list: unknown[] | null = null;

  if (Array.isArray(parsed)) {
    list = parsed;
  } else {
    const obj = asRecord(parsed);
    if (obj && Array.isArray(obj.items)) {
      list = obj.items;
    } else if (obj && Array.isArray(obj.data)) {
      list = obj.data;
    }
  }

  if (!list) {
    throw new NordPassCliError("COMMAND_FAILED", "Unexpected item list output format from NordPass CLI");
  }

  return list
    .map((entry) => asRecord(entry))
    .filter((entry): entry is Record<string, unknown> => entry !== null)
    .map(toSummary)
    .filter((item) => item.id.length > 0);
}

interface FieldSpec {
  key: string;
  aliases: string[];
  label: string;
  secret: boolean;
  isUrl?: boolean;
  isTotp?: boolean;
}

const KNOWN_FIELDS: FieldSpec[] = [
  { key: "username", aliases: ["username", "login"], label: "Username", secret: false },
  { key: "password", aliases: ["password"], label: "Password", secret: true },
  { key: "totp", aliases: ["totp", "otp", "totp_code", "totpCode"], label: "TOTP", secret: true, isTotp: true },
  { key: "url", aliases: ["url", "website"], label: "URL", secret: false, isUrl: true },
  { key: "credential", aliases: ["credential", "api_key", "apiKey", "token"], label: "Credential", secret: true },
  { key: "credential_type", aliases: ["credential_type", "credentialType"], label: "Credential Type", secret: false },
  { key: "base_url", aliases: ["base_url", "baseUrl"], label: "Base URL", secret: false, isUrl: true },
  { key: "valid_from", aliases: ["valid_from", "validFrom"], label: "Valid From", secret: false },
  { key: "expires_at", aliases: ["expires_at", "expiresAt"], label: "Expires At", secret: false },
  {
    key: "cardholder",
    aliases: ["cardholder", "cardholder_name", "cardholderName"],
    label: "Cardholder",
    secret: false,
  },
  { key: "number", aliases: ["number", "card_number", "cardNumber"], label: "Card Number", secret: true },
  { key: "expiry", aliases: ["expiry", "expiration", "expiry_date", "expiryDate"], label: "Expiry", secret: false },
  { key: "cvc", aliases: ["cvc", "cvv", "security_code", "securityCode"], label: "CVC", secret: true },
  { key: "pin", aliases: ["pin"], label: "PIN", secret: true },
  { key: "full_name", aliases: ["full_name", "fullName"], label: "Full Name", secret: false },
  { key: "email", aliases: ["email"], label: "Email", secret: false },
  { key: "phone", aliases: ["phone", "phone_number", "phoneNumber"], label: "Phone", secret: false },
  { key: "address1", aliases: ["address1", "address_1"], label: "Address Line 1", secret: false },
  { key: "address2", aliases: ["address2", "address_2"], label: "Address Line 2", secret: false },
  { key: "city", aliases: ["city"], label: "City", secret: false },
  { key: "state", aliases: ["state", "region"], label: "State", secret: false },
  { key: "zip", aliases: ["zip", "postal_code", "postalCode"], label: "ZIP / Postal Code", secret: false },
  { key: "country", aliases: ["country"], label: "Country", secret: false },
  { key: "admin_url", aliases: ["admin_url", "adminUrl"], label: "Admin URL", secret: false, isUrl: true },
  { key: "admin_username", aliases: ["admin_username", "adminUsername"], label: "Admin Username", secret: false },
  { key: "admin_password", aliases: ["admin_password", "adminPassword"], label: "Admin Password", secret: true },
  {
    key: "hosting_provider",
    aliases: ["hosting_provider", "hostingProvider"],
    label: "Hosting Provider",
    secret: false,
  },
  { key: "database_type", aliases: ["database_type", "databaseType"], label: "Database Type", secret: false },
  { key: "server", aliases: ["server", "host"], label: "Server", secret: false },
  { key: "port", aliases: ["port"], label: "Port", secret: false },
  { key: "database", aliases: ["database", "database_name", "databaseName"], label: "Database", secret: false },
  { key: "sid", aliases: ["sid"], label: "SID", secret: false },
  { key: "private_key", aliases: ["private_key", "privateKey"], label: "Private Key", secret: true },
  { key: "public_key", aliases: ["public_key", "publicKey"], label: "Public Key", secret: false },
  { key: "passphrase", aliases: ["passphrase"], label: "Passphrase", secret: true },
  { key: "note", aliases: ["note", "notes"], label: "Note", secret: false },
];

const IGNORED_META_KEYS = new Set([
  "id",
  "uuid",
  "title",
  "name",
  "type",
  "item_type",
  "itemType",
  "folder",
  "folder_id",
  "folderId",
  "folder_name",
  "folderName",
  "created_at",
  "createdAt",
  "updated_at",
  "updatedAt",
  "last_used_at",
  "lastUsedAt",
  "shared",
  "is_shared",
  "isShared",
  "custom_fields",
  "customFields",
  "fields",
  "urls",
  "tags",
]);

function humanizeKey(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return spaced.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function isLikelySecretKey(key: string): boolean {
  const lower = key.toLowerCase().replace(/[_-]+/g, " ");
  if (/\bpublic\s+key\b/.test(lower)) {
    return false;
  }
  return (
    lower.includes("password") ||
    lower.includes("secret") ||
    lower.includes("token") ||
    lower.includes("private") ||
    lower.includes("passphrase") ||
    lower.includes("credential") ||
    lower.includes("bearer") ||
    lower.includes("recovery") ||
    lower.includes("backup code") ||
    lower.includes("apikey") ||
    lower.includes("api key") ||
    lower.includes("access key") ||
    lower.includes("auth key") ||
    lower.includes("ssh key") ||
    lower.includes("cvv") ||
    lower.includes("cvc") ||
    lower.includes("pin") ||
    lower.includes("totp") ||
    lower.includes("otp") ||
    lower.includes("ssn") ||
    lower.includes("social security") ||
    lower.includes("iban") ||
    lower.includes("routing") ||
    /\bkey\b/.test(lower)
  );
}

function parseCustomFields(record: Record<string, unknown>, consumedKeys: Set<string>): VaultField[] {
  const candidates = [record.custom_fields, record.customFields, record.fields];
  const result: VaultField[] = [];

  for (const list of candidates) {
    if (!Array.isArray(list)) {
      continue;
    }
    for (const rawEntry of list) {
      const entry = asRecord(rawEntry);
      if (!entry) {
        continue;
      }
      const label = pickString(entry, ["label", "name", "key"]);
      const value = pickString(entry, ["value"]);
      if (!label || value === undefined) {
        continue;
      }
      const fieldType = typeof entry.type === "string" ? entry.type.toLowerCase() : "";
      const isTotp =
        fieldType === "totp" || label.toLowerCase().includes("totp") || label.toLowerCase().includes("otp");
      const explicitNonSecret = fieldType === "text" || fieldType === "date" || fieldType === "url";
      const secret =
        isTotp ||
        Boolean(entry.hidden) ||
        Boolean(entry.secret) ||
        fieldType === "hidden" ||
        fieldType === "password" ||
        isLikelySecretKey(label) ||
        !explicitNonSecret;
      const key = `custom:${label.toLowerCase()}`;
      consumedKeys.add(label);
      result.push({
        key,
        label,
        value,
        secret,
        isTotp: isTotp || undefined,
      });
    }
    if (result.length > 0) {
      break;
    }
  }

  return result;
}

export function parseItemDetailOutput(raw: string): VaultItemDetail {
  const parsed = asRecord(parseJson(raw, "item detail"));
  if (!parsed) {
    throw new NordPassCliError("COMMAND_FAILED", "Unexpected item detail output format from NordPass CLI");
  }

  const record = asRecord(parsed.item) ?? parsed;
  const summary = toSummary(record);
  if (!summary.id) {
    throw new NordPassCliError("COMMAND_FAILED", "Item detail response from NordPass CLI is missing an item ID");
  }
  const consumedKeys = new Set<string>(IGNORED_META_KEYS);
  const fields: VaultField[] = [];

  for (const spec of KNOWN_FIELDS) {
    const val = pickString(record, spec.aliases);
    for (const alias of spec.aliases) {
      consumedKeys.add(alias);
    }
    if (val === undefined) {
      continue;
    }
    const secret = spec.key === "note" ? summary.type === "note" : spec.secret;
    fields.push({
      key: spec.key,
      label: spec.label,
      value: val,
      secret,
      isUrl: spec.isUrl,
      isTotp: spec.isTotp,
    });
  }

  if (!fields.some((f) => f.key === "url") && Array.isArray(record.urls)) {
    const validUrls = record.urls
      .map((entry) => asNonEmptyString(entry))
      .filter((entry): entry is string => entry !== undefined);
    validUrls.forEach((urlValue, idx) => {
      fields.push({
        key: idx === 0 ? "url" : `url_${idx + 1}`,
        label: idx === 0 ? "URL" : `URL ${idx + 1}`,
        value: urlValue,
        secret: false,
        isUrl: true,
      });
    });
  }

  const customFields = parseCustomFields(record, consumedKeys);
  fields.push(...customFields);

  for (const [key, rawValue] of Object.entries(record)) {
    if (consumedKeys.has(key)) {
      continue;
    }
    const val = asNonEmptyString(rawValue);
    if (val === undefined) {
      continue;
    }
    // Default unrecognized vault fields to secret (concealed) so custom sensitive data
    // is never accidentally displayed unmasked or copied into clipboard history.
    fields.push({
      key,
      label: humanizeKey(key),
      value: val,
      secret: true,
    });
  }

  const password = fields.find((f) => f.key === "password")?.value;
  const totp = fields.find((f) => f.isTotp)?.value;
  const note = fields.find((f) => f.key === "note")?.value;

  return {
    ...summary,
    fields,
    password,
    totp,
    note,
  };
}

export function parseGenerateOutput(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) {
    return [];
  }
  if (hasConsentPrompt(trimmed)) {
    throw new NordPassCliError(
      "CONSENT_REQUIRED",
      "NordPass CLI requires one-time privacy consent before running non-interactively.",
      {
        hints: ["Run 'np consent' once in Terminal to save your privacy preferences."],
      },
    );
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const parsed = parseJson(trimmed, "generate");
    if (Array.isArray(parsed)) {
      const items: string[] = [];
      for (const entry of parsed) {
        if (typeof entry === "string" && entry.length > 0) {
          items.push(entry);
          continue;
        }
        const obj = asRecord(entry);
        const val = obj ? pickString(obj, ["password", "passphrase", "value"]) : undefined;
        if (val) {
          items.push(val);
        }
      }
      if (items.length === 0) {
        throw new NordPassCliError("COMMAND_FAILED", "Unexpected generator output format from NordPass CLI.");
      }
      return items;
    }

    const obj = asRecord(parsed);
    if (obj) {
      const single = pickString(obj, ["password", "passphrase", "value"]);
      if (single) {
        return [single];
      }
      const listCandidate = obj.passwords ?? obj.passphrases;
      if (Array.isArray(listCandidate)) {
        const filtered = listCandidate.filter((item): item is string => typeof item === "string" && item.length > 0);
        if (filtered.length > 0) {
          return filtered;
        }
      }
    }

    throw new NordPassCliError("COMMAND_FAILED", "Unexpected generator output format from NordPass CLI.");
  }

  return trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

const PRIMARY_FIELD_KEYS_BY_TYPE: Record<VaultItemType, string[]> = {
  password: ["password"],
  server: ["password", "admin_password"],
  database: ["password"],
  api_credential: ["credential"],
  card: ["number"],
  ssh_key: ["private_key", "passphrase"],
  note: ["note"],
  identity: ["email", "phone", "full_name"],
  document: [],
  passkey: [],
  unknown: [],
};

export function getPrimarySecretField(item: VaultItemDetail): VaultField | undefined {
  const keys = PRIMARY_FIELD_KEYS_BY_TYPE[item.type] ?? [];
  for (const key of keys) {
    const match = item.fields.find((f) => f.key === key);
    if (match) {
      return match;
    }
  }
  if (item.type === "document" || item.type === "passkey" || item.type === "unknown") {
    return item.fields.find((f) => f.secret);
  }
  return undefined;
}

export function getUsernameField(item: VaultItemDetail): VaultField | undefined {
  return (
    item.fields.find((f) => f.key === "username") ??
    item.fields.find((f) => f.key === "email") ??
    item.fields.find((f) => f.key === "cardholder") ??
    item.fields.find((f) => f.key === "full_name")
  );
}

export function getTotpField(item: VaultItemDetail): VaultField | undefined {
  return item.fields.find((f) => f.isTotp);
}

export function getUrlField(item: VaultItemDetail): VaultField | undefined {
  return item.fields.find((f) => f.isUrl);
}
