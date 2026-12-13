import { Cache, LocalStorage } from "@raycast/api";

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

/** What notifications have already announced; see notify.ts. */
export const SEEN_KEY = "ikas-seen";

/**
 * Forgets everything that belongs to the previous store: the cached lists, totals and filter
 * options behind useCachedPromise, and what notifications have already announced. Without this
 * another store's orders would show for a moment after reconnecting. The token cache already
 * checks the Client ID, so it can stay.
 */
async function forgetStoreData(): Promise<void> {
  new Cache().clear();
  await LocalStorage.removeItem(SEEN_KEY);
}

export async function saveCredentials(credentials: Credentials): Promise<void> {
  const previous = await getCredentials();
  if (previous?.clientId !== credentials.clientId) await forgetStoreData();
  await LocalStorage.setItem(CREDENTIALS_KEY, JSON.stringify(credentials));
}

export async function clearCredentials(): Promise<void> {
  await LocalStorage.removeItem(CREDENTIALS_KEY);
  await LocalStorage.removeItem(TOKEN_KEY);
  await forgetStoreData();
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
