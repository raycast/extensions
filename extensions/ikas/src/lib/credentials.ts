import { LocalStorage } from "@raycast/api";

const CREDENTIALS_KEY = "ikas-credentials";
export const TOKEN_KEY = "ikas-token";

export interface Credentials {
  storeName: string;
  clientId: string;
  clientSecret: string;
}

/** Raycast's LocalStorage is encrypted, so the client secret is never stored in plain text. */
export async function getCredentials(): Promise<Credentials | undefined> {
  const raw = await LocalStorage.getItem<string>(CREDENTIALS_KEY);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<Credentials>;
    if (parsed.storeName && parsed.clientId && parsed.clientSecret) return parsed as Credentials;
  } catch {
    // Corrupt entry: treat as not connected.
  }
  return undefined;
}

export async function saveCredentials(credentials: Credentials): Promise<void> {
  await LocalStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
}

export async function clearCredentials(): Promise<void> {
  await LocalStorage.removeItem(CREDENTIALS_KEY);
  await LocalStorage.removeItem(TOKEN_KEY);
}

/**
 * Accepts what people actually paste: "mystore", "mystore.myikas.com" or a full admin URL.
 * Returns the store's subdomain, or undefined when it is not a valid store name.
 */
export function parseStoreName(input: string): string | undefined {
  let text = input.trim().toLowerCase();
  if (!text) return undefined;
  text = text.replace(/^https?:\/\//, "").split(/[/?#]/)[0];
  if (text.endsWith(".myikas.com")) text = text.slice(0, -".myikas.com".length);
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(text) ? text : undefined;
}

export function privateAppsUrl(storeName: string): string {
  return `https://${storeName}.myikas.com/admin/authorized-app/private`;
}
