import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { executeSQL } from "@raycast/utils";
import { fetchAllContacts, fetchContactsForChatIdentifiers } from "swift:../../swift/contacts";
import { persistedCatalogToContacts } from "../contact-catalog-persist";
import { createContactMap } from "../contact-map-persist";
import { createMessagesCache, loadPersistedContactCatalog, savePersistedContactCatalog } from "../messages-cache";
import type { Contact } from "../types";

export const DB_PATH = resolve(homedir(), "Library/Messages/chat.db");

export const SORT_DATE = "COALESCE(NULLIF(chat_message_join.message_date, 0), message.date)";

export const NOT_REACTION = `(message.associated_message_type IS NULL OR (message.associated_message_type != 1000 AND message.associated_message_type NOT BETWEEN 2000 AND 2007 AND message.associated_message_type NOT BETWEEN 3000 AND 3007 AND message.associated_message_type != 4000))`;

const APPLE_EPOCH_MS = 978307200000;

export function quoteSQL(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export async function query<T>(sql: string): Promise<T[]> {
  return (await executeSQL<T>(DB_PATH, sql)) ?? [];
}

export function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export function digitsOf(value: string): string {
  return value.replace(/\D/g, "");
}

export function parseDate(value: string | undefined, field: "from" | "to"): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  let ms: number;
  if (dateOnly) {
    const [, y, m, d] = dateOnly;
    ms = new Date(Number(y), Number(m) - 1, Number(d) + (field === "to" ? 1 : 0)).getTime();
  } else {
    ms = Date.parse(trimmed);
  }
  if (Number.isNaN(ms)) throw new Error(`${field} must be an ISO 8601 date or date-time.`);
  return ms;
}

export function msToAppleNs(ms: number): string {
  return (BigInt(Math.trunc(ms - APPLE_EPOCH_MS)) * 1000000n).toString();
}

export function appleNsToMs(ns: string | number): number {
  return Number(BigInt(ns) / 1000000n) + APPLE_EPOCH_MS;
}

const weekdayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short" });

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatLocal(ms: number): string {
  const d = new Date(ms);
  return `${weekdayFormat.format(d)} ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function timeHeader() {
  return {
    now: formatLocal(Date.now()),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export function isDatabaseError(error: unknown): boolean {
  return error instanceof Error && /database|authorization|permission/i.test(error.message);
}

export const DATABASE_HINT =
  "The Messages database could not be read. Ask the user to grant Raycast Full Disk Access in System Settings > Privacy & Security.";

export type NameResolver = {
  name: (handle: string | null | undefined) => string;
  contactId: (handle: string | null | undefined) => string | undefined;
};

export async function createNameResolver(handles: Iterable<string | null | undefined>): Promise<NameResolver> {
  const unique = [...new Set([...handles].filter((h): h is string => Boolean(h)))];
  let map = new Map<string, Contact>();
  if (unique.length > 0) {
    try {
      const contacts = (await fetchContactsForChatIdentifiers(unique)) as Contact[];
      map = createContactMap(contacts);
    } catch {
      map = new Map();
    }
  }
  const lookup = (handle: string) => map.get(handle) ?? map.get(handle.toLowerCase());
  return {
    name(handle) {
      if (!handle) return "Unknown";
      const contact = lookup(handle);
      const full = contact ? [contact.givenName, contact.familyName].filter(Boolean).join(" ") : "";
      return contact?.displayName || full || handle;
    },
    contactId(handle) {
      return handle ? lookup(handle)?.id : undefined;
    },
  };
}

const CONTACT_CATALOG_MAX_AGE_MS = 5 * 60 * 1000;
let pendingContactCatalog: Promise<Contact[]> | undefined;

export async function loadContactCatalog(): Promise<Contact[]> {
  const cache = createMessagesCache();
  const persisted = loadPersistedContactCatalog(cache);
  if (persisted.updatedAtEpochMs > Date.now() - CONTACT_CATALOG_MAX_AGE_MS) {
    return persistedCatalogToContacts(persisted);
  }
  pendingContactCatalog ??= (async () => {
    const contacts = (await fetchAllContacts()) as Contact[];
    savePersistedContactCatalog(cache, contacts);
    return contacts;
  })().finally(() => {
    pendingContactCatalog = undefined;
  });
  return pendingContactCatalog;
}

export function encodeCursor(payload: Record<string, unknown>, scope: unknown): string {
  const fingerprint = createHash("sha256").update(JSON.stringify(scope)).digest("hex").slice(0, 16);
  return Buffer.from(JSON.stringify({ ...payload, fingerprint })).toString("base64url");
}

export function decodeCursor<T>(cursor: string, scope: unknown): T {
  let parsed: (T & { fingerprint?: string }) | undefined;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    parsed = undefined;
  }
  const fingerprint = createHash("sha256").update(JSON.stringify(scope)).digest("hex").slice(0, 16);
  if (!parsed || parsed.fingerprint !== fingerprint) {
    throw new Error("Invalid cursor. Use the nextCursor from a previous call with the same filters.");
  }
  return parsed;
}
