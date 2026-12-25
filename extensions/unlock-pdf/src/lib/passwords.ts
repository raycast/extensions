import { Icon, LocalStorage } from "@raycast/api";
import { randomUUID } from "crypto";

const PASSWORD_KEY_PREFIX = "pdf-password:";
const BUILT_IN_ICONS = new Set<string>(Object.values(Icon));
const emojiSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export interface SavedPassword {
  id: string;
  name: string;
  password: string;
  createdAt: string;
  icon?: string;
}

export function validateEmoji(value: string): string | undefined {
  const emoji = value.trim();
  if (
    [...emojiSegmenter.segment(emoji)].length !== 1 ||
    !/(\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3)/u.test(emoji)
  ) {
    return "Choose a single emoji";
  }
}

function isPasswordIcon(value: unknown): value is string {
  return typeof value === "string" && (BUILT_IN_ICONS.has(value) || !validateEmoji(value));
}

export function getPasswordIcon(value?: string): string {
  return isPasswordIcon(value) ? value : Icon.Key;
}

export function validatePassword(password: string): string | undefined {
  if (password.length === 0) return "Enter a password";
  if (/[\r\n\0]/.test(password)) return "Passwords cannot contain line breaks or null characters";
}

export async function getPasswords(): Promise<SavedPassword[]> {
  const items = await LocalStorage.allItems();
  const passwords = Object.entries(items)
    .filter(([key]) => key.startsWith(PASSWORD_KEY_PREFIX))
    .map(([key, value]): SavedPassword => {
      let entry: Partial<SavedPassword> | null;
      try {
        entry = typeof value === "string" ? JSON.parse(value) : null;
      } catch {
        throw new Error("Could not read a saved password from storage");
      }
      if (
        !entry ||
        typeof entry.id !== "string" ||
        key !== PASSWORD_KEY_PREFIX + entry.id ||
        typeof entry.name !== "string" ||
        !entry.name.trim() ||
        typeof entry.password !== "string" ||
        validatePassword(entry.password) ||
        typeof entry.createdAt !== "string" ||
        !Number.isFinite(Date.parse(entry.createdAt))
      ) {
        throw new Error("Could not read a saved password from storage");
      }
      return entry as SavedPassword;
    });
  return passwords.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

async function savePassword(name: string, password: string, icon: string, id?: string): Promise<void> {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("Enter a name for this password");
  const validationError = validatePassword(password);
  if (validationError) throw new Error(validationError);
  const trimmedIcon = icon.trim();
  if (!isPasswordIcon(trimmedIcon)) throw new Error("Choose an icon or a single emoji");

  const passwords = await getPasswords();
  const existing = passwords.find((entry) => entry.id === id);
  if (id && !existing) throw new Error("This password has already been removed");
  const otherPasswords = passwords.filter((entry) => entry.id !== id);
  if (otherPasswords.some((entry) => entry.password === password)) {
    throw new Error("This password is already saved");
  }
  if (otherPasswords.some((entry) => entry.name.toLowerCase() === trimmedName.toLowerCase())) {
    throw new Error("A password with this name is already saved. Choose a different name.");
  }

  const entry: SavedPassword = {
    id: existing?.id ?? randomUUID(),
    name: trimmedName,
    password,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    icon: trimmedIcon,
  };
  await LocalStorage.setItem(PASSWORD_KEY_PREFIX + entry.id, JSON.stringify(entry));
}

export async function addPassword(name: string, password: string, icon: string = Icon.Key): Promise<void> {
  await savePassword(name, password, icon);
}

export async function updatePassword(id: string, name: string, password: string, icon: string): Promise<void> {
  await savePassword(name, password, icon, id);
}

export async function removePassword(id: string): Promise<void> {
  await LocalStorage.removeItem(PASSWORD_KEY_PREFIX + id);
}
